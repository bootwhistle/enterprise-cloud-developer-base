const AWS = require('aws-sdk');

const TOPIC_NAME = 'coupons';
const SUBJECT = 'A new coupon is available';

// Inside LocalStack the lambda reaches SNS through the LocalStack host;
// on real AWS neither variable is set and the SDK uses its default endpoint.
function snsEndpoint() {
  if (process.env.AWS_ENDPOINT_URL) return process.env.AWS_ENDPOINT_URL;
  if (process.env.LOCALSTACK_HOSTNAME) {
    return `http://${process.env.LOCALSTACK_HOSTNAME}:${process.env.EDGE_PORT || 4566}`;
  }
  return undefined;
}

// COUPONS_TOPIC_ARN is set by the update script. Without it, the ARN is built
// from the lambda's own ARN (same region and account): arn:aws:lambda:<region>:<account>:function:<name>
function topicArn(context) {
  if (process.env.COUPONS_TOPIC_ARN) return process.env.COUPONS_TOPIC_ARN;
  const parts = context && context.invokedFunctionArn ? context.invokedFunctionArn.split(':') : [];
  if (parts.length < 5) return undefined;
  return `arn:aws:sns:${parts[3]}:${parts[4]}:${TOPIC_NAME}`;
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

function isText(value) {
  return typeof value === 'string' && value.trim() !== '';
}

// Reads the JSON body of the API Gateway proxy event. coupon_id is required;
// "message" is optional and replaces the default text when given.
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
  if (!isText(body.coupon_id)) {
    throw new RangeError('coupon_id is required');
  }
  if (body.message !== undefined && !isText(body.message)) {
    throw new RangeError('message must be a non-empty string');
  }
  return body;
}

// Default e-mail text, from samples/t5_sample_notification_message.txt.
function notificationText(coupon) {
  if (isText(coupon.message)) return coupon.message;
  return [
    'Dear customer,',
    '',
    'We are glad to inform you that a new coupon is available in our system:',
    `Coupon code: ${coupon.coupon_code || ''}`,
    `Title: ${coupon.title || ''}`,
    `Description: ${coupon.description || ''}`,
    '',
    'Enjoy,',
    'Ideal Trip Team'
  ].join('\n');
}

// POST /coupons/notification_sender - publishes "A new coupon is available"
// to the coupons SNS topic, which e-mails every subscriber.
exports.handler = async function(event, context) {
  let coupon;
  try {
    coupon = parseBody(event);
  } catch (error) {
    return response(400, { message: error.message });
  }

  const arn = topicArn(context);
  if (!arn) {
    console.error('COUPONS_TOPIC_ARN is not set and could not be derived');
    return response(500, { message: 'Notification topic is not configured' });
  }

  const sns = new AWS.SNS({ endpoint: snsEndpoint() });

  try {
    const result = await sns.publish({
      TopicArn: arn,
      Subject: SUBJECT,
      Message: notificationText(coupon),
      MessageAttributes: {
        coupon_id: { DataType: 'String', StringValue: coupon.coupon_id }
      }
    }).promise();

    return response(200, {
      status: 'success',
      message: SUBJECT,
      couponId: coupon.coupon_id,
      topicArn: arn,
      messageId: result.MessageId
    });
  } catch (error) {
    console.error('Failed to send coupon notification', error);
    return response(500, { message: 'Failed to send coupon notification' });
  }
};
