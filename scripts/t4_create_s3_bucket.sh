#!/bin/bash

BUCKET_NAME="coupons"
REGION="us-east-1"

function fail() {
  echo $2
  exit 1
}

echo "Creating S3 bucket ${BUCKET_NAME} with a private ACL"
awslocal s3api create-bucket \
    --bucket "${BUCKET_NAME}" \
    --region "${REGION}" \
    --acl private
[ $? == 0 ] || fail 1 "Failed to create bucket"

echo "Blocking all public access to ${BUCKET_NAME}"
awslocal s3api put-public-access-block \
    --bucket "${BUCKET_NAME}" \
    --public-access-block-configuration "BlockPublicAcls=true,IgnorePublicAcls=true,BlockPublicPolicy=true,RestrictPublicBuckets=true"
[ $? == 0 ] || fail 2 "Failed to block public access"

echo "Bucket ACL (owner FULL_CONTROL only = private)"
awslocal s3api get-bucket-acl --bucket "${BUCKET_NAME}"
[ $? == 0 ] || fail 3 "Failed to read bucket ACL"

echo "${BUCKET_NAME} bucket created successfully"
