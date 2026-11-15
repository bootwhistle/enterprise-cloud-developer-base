#!/bin/bash

# Denies object and bucket deletes unless the request was made with MFA.
# BoolIfExists also denies requests that carry no MFA information at all
# (for example long-term access keys), not only ones where it is false.
BUCKET_NAME="coupons"

function fail() {
  echo $2
  exit 1
}

echo "Adding the deny-delete-without-MFA policy to ${BUCKET_NAME}"
awslocal s3api put-bucket-policy \
    --bucket "${BUCKET_NAME}" \
    --policy file://scripts/coupons_bucket_policy.json
[ $? == 0 ] || fail 1 "Failed to add bucket policy"

echo "Policy now on ${BUCKET_NAME}"
awslocal s3api get-bucket-policy --bucket "${BUCKET_NAME}" --query Policy --output text
[ $? == 0 ] || fail 2 "Failed to read bucket policy"

echo "Bucket policy added successfully"
