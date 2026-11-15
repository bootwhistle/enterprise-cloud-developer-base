const fs = require('fs');
const path = require('path');
const AWS = require('aws-sdk');
const AWSMock = require('aws-sdk-mock');
const { handler } = require('../index.js');

const inputEvent = require('../../../samples/t5_sample_notification_input_event.json');
const template = fs.readFileSync(
  path.join(__dirname, '../../../samples/t5_sample_notification_message.txt'), 'utf8')
  .replace(/\r\n/g, '\n');

const TOPIC_ARN = 'arn:aws:sns:us-east-1:000000000000:coupons';
const context = { invokedFunctionArn: 'arn:aws:lambda:us-east-1:000000000000:function:coupons_notification_sender' };

// Minimal API Gateway proxy event for POST /coupons/notification_sender
function apiGatewayEvent(body) {
  return {
    resource: '/coupons/notification_sender',
    path: '/coupons/notification_sender',
    httpMethod: 'POST',
    headers: { 'Content-Type': 'application/json' },
    pathParameters: null,
    body: body === undefined ? null : (typeof body === 'string' ? body : JSON.stringify(body)),
    isBase64Encoded: false
  };
}

describe('Coupon notification sender', () => {
  let published;

  beforeAll(() => {
    AWSMock.setSDKInstance(AWS);
  });

  beforeEach(() => {
    published = undefined;
    delete process.env.COUPONS_TOPIC_ARN;
    AWSMock.mock('SNS', 'publish', (params, callback) => {
      published = params;
      callback(null, { MessageId: 'b0f1c3d2-0000-4000-8000-000000000001' });
    });
  });

  afterEach(() => {
    AWSMock.restore('SNS');
  });

  test('Should publish "A new coupon is available" to the coupons topic', async () => {
    const response = await handler(apiGatewayEvent(inputEvent), context);

    expect(published.TopicArn).toBe(TOPIC_ARN);
    expect(published.Subject).toBe('A new coupon is available');
    expect(published.MessageAttributes.coupon_id.StringValue).toBe(inputEvent.coupon_id);
    expect(response.statusCode).toBe(200);
    expect(JSON.parse(response.body)).toStrictEqual({
      status: 'success',
      message: 'A new coupon is available',
      couponId: inputEvent.coupon_id,
      topicArn: TOPIC_ARN,
      messageId: 'b0f1c3d2-0000-4000-8000-000000000001'
    });
  });

  test('Should fill the sample message template with the coupon details', async () => {
    await handler(apiGatewayEvent(inputEvent), context);

    const expected = template
      .replace('<coupon-code>', inputEvent.coupon_code)
      .replace('<title>', inputEvent.title)
      .replace('<description>', inputEvent.description);
    expect(published.Message.trim()).toBe(expected.trim());
    expect(published.Message).toContain('a new coupon is available');
  });

  test('Should use the message from the request when one is given', async () => {
    const body = { coupon_id: inputEvent.coupon_id, message: 'SAVE20 is live now' };

    const response = await handler(apiGatewayEvent(body), context);

    expect(response.statusCode).toBe(200);
    expect(published.Subject).toBe('A new coupon is available');
    expect(published.Message).toBe('SAVE20 is live now');
  });

  test('Should use COUPONS_TOPIC_ARN when it is set', async () => {
    process.env.COUPONS_TOPIC_ARN = 'arn:aws:sns:ca-central-1:123456789012:coupons';

    await handler(apiGatewayEvent(inputEvent), context);

    expect(published.TopicArn).toBe('arn:aws:sns:ca-central-1:123456789012:coupons');
  });

  test('Should return 400 when coupon_id is missing', async () => {
    const response = await handler(apiGatewayEvent({ message: 'hello' }), context);

    expect(response.statusCode).toBe(400);
    expect(JSON.parse(response.body).message).toBe('coupon_id is required');
    expect(published).toBeUndefined();
  });

  test('Should return 400 when message is empty', async () => {
    const response = await handler(apiGatewayEvent({ coupon_id: 'abc', message: '  ' }), context);

    expect(response.statusCode).toBe(400);
    expect(JSON.parse(response.body).message).toBe('message must be a non-empty string');
  });

  test('Should return 400 when the body is missing or not JSON', async () => {
    expect((await handler(apiGatewayEvent(), context)).statusCode).toBe(400);
    expect((await handler(apiGatewayEvent('{oops'), context)).statusCode).toBe(400);
  });

  test('Should return 500 when the topic cannot be determined', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => {});

    const response = await handler(apiGatewayEvent(inputEvent), {});

    expect(response.statusCode).toBe(500);
    expect(published).toBeUndefined();
    console.error.mockRestore();
  });

  test('Should return 500 when SNS fails', async () => {
    AWSMock.restore('SNS');
    AWSMock.mock('SNS', 'publish', (params, callback) => callback(new Error('NotFound')));
    jest.spyOn(console, 'error').mockImplementation(() => {});

    const response = await handler(apiGatewayEvent(inputEvent), context);

    expect(response.statusCode).toBe(500);
    expect(JSON.parse(response.body).message).toBe('Failed to send coupon notification');
    console.error.mockRestore();
  });
});
