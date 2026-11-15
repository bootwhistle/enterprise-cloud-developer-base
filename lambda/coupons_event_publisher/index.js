const AWS = require('aws-sdk');

const STREAM_NAME = process.env.COUPONS_STREAM || 'coupons';

// Fields the API client must send. provider_id and campaign_id make up the
// partition key, so all events of one campaign go to the same shard, in order.
const REQUIRED_FIELDS = ['event_id', 'event_type', 'provider_id', 'campaign_id', 'coupon_id'];

// Fields copied into the stream message (see samples/t5_sample_stream_message.json).
const MESSAGE_FIELDS = [
  'event_id', 'event_type', 'coupon_id', 'title', 'description',
  'coupon_code', 'start_date', 'end_date'
];

// Inside LocalStack the lambda reaches Kinesis through the LocalStack host;
// on real AWS neither variable is set and the SDK uses its default endpoint.
function kinesisEndpoint() {
  if (process.env.AWS_ENDPOINT_URL) return process.env.AWS_ENDPOINT_URL;
  if (process.env.LOCALSTACK_HOSTNAME) {
    return `http://${process.env.LOCALSTACK_HOSTNAME}:${process.env.EDGE_PORT || 4566}`;
  }
  return undefined;
}

function response(statusCode, body) {
  return {
    statusCode,
    headers: {
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(body)
  };
}

// Reads the JSON body of the API Gateway proxy event.
function parseBody(event) {
  if (!event || !event.body) {
    throw new RangeError('Request body is required');
  }
  const rawBody = event.isBase64Encoded ?
    Buffer.from(event.body, 'base64').toString('utf8') :
    event.body;

  let body;
  try {
    body = JSON.parse(rawBody);
  } catch (error) {
    throw new RangeError('Request body must be valid JSON');
  }
  if (body === null || typeof body !== 'object' || Array.isArray(body)) {
    throw new RangeError('Request body must be a JSON object');
  }

  const missing = REQUIRED_FIELDS.filter((field) =>
    typeof body[field] !== 'string' || body[field].trim() === '');
  if (missing.length > 0) {
    throw new RangeError(`Missing required fields: ${missing.join(', ')}`);
  }
  return body;
}

function streamMessage(body) {
  const message = {};
  MESSAGE_FIELDS.forEach((field) => {
    if (body[field] !== undefined) message[field] = body[field];
  });
  return message;
}

// POST /coupons/event_publisher - puts the coupon event on the coupons Kinesis stream.
exports.handler = async function(event) {
  let body;
  try {
    body = parseBody(event);
  } catch (error) {
    return response(400, { message: error.message });
  }

  const partitionKey = `${body.provider_id}#${body.campaign_id}`;
  const kinesis = new AWS.Kinesis({ endpoint: kinesisEndpoint() });

  try {
    const result = await kinesis.putRecord({
      StreamName: STREAM_NAME,
      PartitionKey: partitionKey,
      Data: JSON.stringify(streamMessage(body))
    }).promise();

    return response(200, {
      status: 'success',
      stream: STREAM_NAME,
      partitionKey,
      shardId: result.ShardId,
      sequenceNumber: result.SequenceNumber
    });
  } catch (error) {
    console.error('Failed to publish coupon event', error);
    return response(500, { message: 'Failed to publish coupon event' });
  }
};
