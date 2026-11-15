#!/bin/bash

TOPIC_NAME="coupons"

function fail() {
  echo $2
  exit 1
}

echo "Creating SNS topic ${TOPIC_NAME}"
TOPIC_ARN=$(awslocal sns create-topic --name "${TOPIC_NAME}" --query TopicArn --output text)
[ $? == 0 ] && [ -n "${TOPIC_ARN}" ] || fail 1 "Failed to create topic"
echo "Topic ARN ${TOPIC_ARN}"

awslocal sns get-topic-attributes --topic-arn "${TOPIC_ARN}"

echo "Topic ${TOPIC_NAME} created successfully"
