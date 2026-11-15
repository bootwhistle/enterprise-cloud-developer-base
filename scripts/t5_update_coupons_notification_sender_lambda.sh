#!/bin/bash

FUNCTION_NAME="coupons_notification_sender"
TOPIC_NAME="coupons"

function fail() {
  echo $2
  exit 1
}

echo "Retrieving ${TOPIC_NAME} topic ARN"
TOPIC_ARN=$(awslocal sns list-topics --query "Topics[?ends_with(TopicArn, \`:${TOPIC_NAME}\`)].TopicArn" --output text)
[ -n "${TOPIC_ARN}" ] || fail 1 "Topic ${TOPIC_NAME} not found - run t5_create_coupons_topic.sh first"
echo "Topic ARN ${TOPIC_ARN}"

echo "Creating deployment package for ${FUNCTION_NAME} function"
# aws-sdk (v2) is provided by the nodejs14.x runtime and node_modules only holds
# dev dependencies (jest/eslint/aws-sdk-mock), so only index.js is packaged.
PROJECT_DIR=$(pwd)
rm -f "${PROJECT_DIR}/${FUNCTION_NAME}.zip"
cd ./lambda/${FUNCTION_NAME}
zip -r "${PROJECT_DIR}/${FUNCTION_NAME}.zip" index.js
[ $? == 0 ] || fail 2 "Failed to create deployment package"
cd $PROJECT_DIR

echo "Updating ${FUNCTION_NAME} function code"
awslocal lambda update-function-code \
    --function-name "${FUNCTION_NAME}" \
    --zip-file fileb://${FUNCTION_NAME}.zip
[ $? == 0 ] || fail 3 "Failed to update function code"

echo "Waiting for ${FUNCTION_NAME} function update to finish"
awslocal lambda wait function-updated-v2 --function-name "${FUNCTION_NAME}"
[ $? == 0 ] || fail 4 "Function update did not finish"

echo "Setting ${FUNCTION_NAME} environment (topic ${TOPIC_ARN})"
awslocal lambda update-function-configuration \
    --function-name "${FUNCTION_NAME}" \
    --environment "Variables={COUPONS_TOPIC_ARN=${TOPIC_ARN}}"
[ $? == 0 ] || fail 5 "Failed to update function configuration"

awslocal lambda wait function-updated-v2 --function-name "${FUNCTION_NAME}"
[ $? == 0 ] || fail 6 "Function configuration update did not finish"

echo "${FUNCTION_NAME} function updated successfully"
