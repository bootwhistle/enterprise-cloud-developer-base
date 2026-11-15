const AWS = require('aws-sdk');

const BUCKET_NAME = process.env.COUPONS_BUCKET || 'coupons';
const DEFAULT_OBJECT_KEY = 'coupon.json';
const CONTENT_TYPE = 'application/json';
const URL_EXPIRES_IN_SECONDS = 300;

// Only plain .json file names are accepted, so a client cannot write outside
// the bucket root (no "/" or "..") or upload other file types.
const FILE_NAME_PATTERN = /^[A-Za-z0-9_-][A-Za-z0-9_.-]*\.json$/;

// The URL is signed for the host the client will call. On real AWS no variable
// is set and the SDK signs for the regional S3 endpoint. On LocalStack,
// S3_PRESIGN_ENDPOINT is set to http://localhost:4566 so the URL works from the
// host machine (the lambda container's own LocalStack address is not reachable there).
function s3Client() {
  const endpoint = process.env.S3_PRESIGN_ENDPOINT;
  return new AWS.S3({
    signatureVersion: 'v4',
    endpoint: endpoint || undefined,
    s3ForcePathStyle: Boolean(endpoint)
  });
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

// Optional body {"filename": "<name>.json"}; without it the object is coupon.json.
function objectKeyFrom(event) {
  if (!event || !event.body) {
    return DEFAULT_OBJECT_KEY;
  }

  const rawBody = event.isBase64Encoded ?
    Buffer.from(event.body, 'base64').toString('utf8') :
    event.body;
  const body = JSON.parse(rawBody);

  if (body === null || typeof body !== 'object' || body.filename === undefined) {
    return DEFAULT_OBJECT_KEY;
  }
  if (typeof body.filename !== 'string' || !FILE_NAME_PATTERN.test(body.filename)) {
    throw new RangeError('filename must be a plain file name ending in .json');
  }
  return body.filename;
}

// POST /coupons/import_presigned_url - returns a pre-signed PUT URL the client
// uses to upload the coupon file straight to the coupons S3 bucket.
exports.handler = async function(event) {
  let key;
  try {
    key = objectKeyFrom(event);
  } catch (error) {
    const message = error instanceof RangeError ? error.message : 'Request body must be valid JSON';
    return response(400, { message });
  }

  try {
    const uploadUrl = await s3Client().getSignedUrlPromise('putObject', {
      Bucket: BUCKET_NAME,
      Key: key,
      ContentType: CONTENT_TYPE,
      Expires: URL_EXPIRES_IN_SECONDS
    });

    return response(200, {
      uploadUrl,
      method: 'PUT',
      bucket: BUCKET_NAME,
      key,
      contentType: CONTENT_TYPE,
      expiresIn: URL_EXPIRES_IN_SECONDS
    });
  } catch (error) {
    console.error('Failed to create pre-signed URL', error);
    return response(500, { message: 'Failed to create pre-signed URL' });
  }
};
