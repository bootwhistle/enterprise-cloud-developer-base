#!/bin/bash

STREAM_NAME="coupons"
SHARD_COUNT=5

function fail() {
  echo $2
  exit 1
}

echo "Creating Kinesis stream ${STREAM_NAME} with ${SHARD_COUNT} shards"
awslocal kinesis create-stream \
    --stream-name "${STREAM_NAME}" \
    --shard-count ${SHARD_COUNT}
[ $? == 0 ] || fail 1 "Failed to create stream"

echo "Waiting for stream ${STREAM_NAME} to become ACTIVE"
awslocal kinesis wait stream-exists --stream-name "${STREAM_NAME}"
[ $? == 0 ] || fail 2 "Stream did not become active"

awslocal kinesis describe-stream-summary --stream-name "${STREAM_NAME}"
awslocal kinesis list-shards --stream-name "${STREAM_NAME}" --query "Shards[].ShardId"

echo "Stream ${STREAM_NAME} created successfully"
