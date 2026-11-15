const AWS = require('aws-sdk');
const AWSMock = require('aws-sdk-mock');
const { handler } = require('../index.js');

const inputEvent = require('../../../samples/t5_sample_stream_input_event.json');
const expectedMessage = require('../../../samples/t5_sample_stream_message.json');

// Minimal API Gateway proxy event for POST /coupons/event_publisher
function apiGatewayEvent(body) {
  return {
    resource: '/coupons/event_publisher',
    path: '/coupons/event_publisher',
    httpMethod: 'POST',
    headers: { 'Content-Type': 'application/json' },
    pathParameters: null,
    body: body === undefined ? null : (typeof body === 'string' ? body : JSON.stringify(body)),
    isBase64Encoded: false
  };
}

describe('Coupon event publisher', () => {

  beforeAll(() => {
    AWSMock.setSDKInstance(AWS);
  });

  afterEach(() => {
    AWSMock.restore();
  });

  test('Should put the coupon event on the coupons stream', async () => {
    let requestedParams;
    AWSMock.mock('Kinesis', 'putRecord', (params, callback) => {
      requestedParams = params;
      callback(null, { ShardId: 'shardId-000000000002', SequenceNumber: '4960' });
    });

    const response = await handler(apiGatewayEvent(inputEvent), null);
    const body = JSON.parse(response.body);

    expect(requestedParams.StreamName).toBe('coupons');
    expect(requestedParams.PartitionKey).toBe('FAIRMONT#CHRISTMAS2022');
    expect(JSON.parse(requestedParams.Data)).toStrictEqual(expectedMessage);
    expect(response.statusCode).toBe(200);
    expect(response.headers['Content-Type']).toBe('application/json');
    expect(body).toStrictEqual({
      status: 'success',
      stream: 'coupons',
      partitionKey: 'FAIRMONT#CHRISTMAS2022',
      shardId: 'shardId-000000000002',
      sequenceNumber: '4960'
    });
  });

  test('Should accept a base64 encoded body', async () => {
    AWSMock.mock('Kinesis', 'putRecord', (params, callback) => {
      callback(null, { ShardId: 'shardId-000000000000', SequenceNumber: '1' });
    });

    const event = apiGatewayEvent(Buffer.from(JSON.stringify(inputEvent)).toString('base64'));
    event.isBase64Encoded = true;
    const response = await handler(event, null);

    expect(response.statusCode).toBe(200);
  });

  test('Should return 400 when the body is missing', async () => {
    const response = await handler(apiGatewayEvent(), null);

    expect(response.statusCode).toBe(400);
    expect(JSON.parse(response.body).message).toBe('Request body is required');
  });

  test('Should return 400 when the body is not valid JSON', async () => {
    const response = await handler(apiGatewayEvent('{not json'), null);

    expect(response.statusCode).toBe(400);
    expect(JSON.parse(response.body).message).toBe('Request body must be valid JSON');
  });

  test.each(['event_id', 'event_type', 'provider_id', 'campaign_id', 'coupon_id'])(
    'Should return 400 when %s is missing', async (field) => {
      const incomplete = { ...inputEvent };
      delete incomplete[field];

      const response = await handler(apiGatewayEvent(incomplete), null);

      expect(response.statusCode).toBe(400);
      expect(JSON.parse(response.body).message).toBe(`Missing required fields: ${field}`);
    });

  test('Should return 500 when Kinesis fails', async () => {
    AWSMock.mock('Kinesis', 'putRecord', (params, callback) => {
      callback(new Error('ResourceNotFoundException'));
    });
    jest.spyOn(console, 'error').mockImplementation(() => {});

    const response = await handler(apiGatewayEvent(inputEvent), null);

    expect(response.statusCode).toBe(500);
    expect(JSON.parse(response.body).message).toBe('Failed to publish coupon event');
    console.error.mockRestore();
  });
});
