const { handler } = require('../index.js');

// Signing happens locally in the SDK (no network call), so these tests sign
// real URLs with dummy credentials and check what the client would receive.
process.env.AWS_ACCESS_KEY_ID = 'test';
process.env.AWS_SECRET_ACCESS_KEY = 'test';
process.env.AWS_REGION = 'us-east-1';

// Minimal API Gateway proxy event for POST /coupons/import_presigned_url
function apiGatewayEvent(body) {
  return {
    resource: '/coupons/import_presigned_url',
    path: '/coupons/import_presigned_url',
    httpMethod: 'POST',
    headers: { 'Content-Type': 'application/json' },
    queryStringParameters: null,
    pathParameters: null,
    body: body === undefined ? null : body,
    isBase64Encoded: false
  };
}

describe('Coupon import pre-signed url', () => {

  afterEach(() => {
    delete process.env.S3_PRESIGN_ENDPOINT;
  });

  test('Should return a pre-signed PUT url for coupon.json in the coupons bucket', async () => {
    const response = await handler(apiGatewayEvent(), null);
    const body = JSON.parse(response.body);

    expect(response.statusCode).toBe(200);
    expect(response.headers['Content-Type']).toBe('application/json');
    expect(body.method).toBe('PUT');
    expect(body.bucket).toBe('coupons');
    expect(body.key).toBe('coupon.json');
    expect(body.contentType).toBe('application/json');
    expect(body.expiresIn).toBe(300);

    const url = new URL(body.uploadUrl);
    expect(url.pathname).toBe('/coupon.json');
    expect(url.hostname).toBe('coupons.s3.amazonaws.com');
    expect(url.searchParams.get('X-Amz-Algorithm')).toBe('AWS4-HMAC-SHA256');
    expect(url.searchParams.get('X-Amz-Expires')).toBe('300');
    expect(url.searchParams.get('X-Amz-Signature')).toMatch(/^[0-9a-f]{64}$/);
  });

  test('Should sign for the LocalStack endpoint with path-style urls when S3_PRESIGN_ENDPOINT is set', async () => {
    process.env.S3_PRESIGN_ENDPOINT = 'http://localhost:4566';

    const response = await handler(apiGatewayEvent(), null);
    const url = new URL(JSON.parse(response.body).uploadUrl);

    expect(response.statusCode).toBe(200);
    expect(url.origin).toBe('http://localhost:4566');
    expect(url.pathname).toBe('/coupons/coupon.json');
  });

  test('Should use the filename from the request body when one is given', async () => {
    const event = apiGatewayEvent(JSON.stringify(require('../../../samples/t4_sample_coupon_import_presigned_url_event.json')));

    const response = await handler(event, null);
    const body = JSON.parse(response.body);

    expect(response.statusCode).toBe(200);
    expect(body.key).toBe('319326de971100158f6fa0daeec978fba1f17e4b.json');
    expect(new URL(body.uploadUrl).pathname).toBe('/319326de971100158f6fa0daeec978fba1f17e4b.json');
  });

  test('Should default to coupon.json when the body has no filename', async () => {
    const response = await handler(apiGatewayEvent('{}'), null);

    expect(response.statusCode).toBe(200);
    expect(JSON.parse(response.body).key).toBe('coupon.json');
  });

  test.each([
    ['../secret.json'],
    ['folder/coupon.json'],
    ['coupon.exe'],
    [''],
    [42]
  ])('Should return 400 for an unsafe filename (%p)', async (filename) => {
    const response = await handler(apiGatewayEvent(JSON.stringify({ filename })), null);

    expect(response.statusCode).toBe(400);
    expect(JSON.parse(response.body).message).toMatch(/filename/);
  });

  test('Should return 400 when the body is not valid JSON', async () => {
    const response = await handler(apiGatewayEvent('not json'), null);

    expect(response.statusCode).toBe(400);
    expect(JSON.parse(response.body).message).toBe('Request body must be valid JSON');
  });
});
