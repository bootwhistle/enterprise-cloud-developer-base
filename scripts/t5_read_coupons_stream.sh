#!/bin/bash

# Reads every record on the coupons stream (all shards, from the start) and
# prints the shard, partition key and decoded JSON message of each one.

STREAM_NAME="coupons"

for SHARD_ID in $(awslocal kinesis list-shards --stream-name "${STREAM_NAME}" --query "Shards[].ShardId" --output text); do
  ITERATOR=$(awslocal kinesis get-shard-iterator --stream-name "${STREAM_NAME}" --shard-id "${SHARD_ID}" \
      --shard-iterator-type TRIM_HORIZON --query ShardIterator --output text)
  awslocal kinesis get-records --shard-iterator "${ITERATOR}" --output json | SHARD_ID="${SHARD_ID}" python -c "
import base64, json, os, sys
for record in json.load(sys.stdin)['Records']:
    print(json.dumps({
        'ShardId': os.environ['SHARD_ID'],
        'PartitionKey': record['PartitionKey'],
        'SequenceNumber': record['SequenceNumber'],
        'Data': json.loads(base64.b64decode(record['Data']))
    }, indent=2))
"
done
