#!/bin/bash

TOPIC_NAME="coupons"
POLICY_TEMPLATE="scripts/coupons_topic_policy.json"

function fail() {
  echo $2
  exit 1
}

echo "Retrieving ${TOPIC_NAME} topic ARN"
TOPIC_ARN=$(awslocal sns list-topics --query "Topics[?ends_with(TopicArn, \`:${TOPIC_NAME}\`)].TopicArn" --output text)
[ -n "${TOPIC_ARN}" ] || fail 1 "Topic ${TOPIC_NAME} not found - run t5_create_coupons_topic.sh first"
ACCOUNT_ID=$(echo "${TOPIC_ARN}" | cut -d: -f5)
echo "Topic ARN ${TOPIC_ARN} (account ${ACCOUNT_ID})"

# The template has placeholders for the topic ARN and the account id,
# so the same file works on LocalStack (000000000000) and on AWS.
POLICY=$(sed -e "s|__TOPIC_ARN__|${TOPIC_ARN}|g" -e "s|__ACCOUNT_ID__|${ACCOUNT_ID}|g" "${POLICY_TEMPLATE}")

echo "Adding policy: only the email protocol can subscribe"
awslocal sns set-topic-attributes \
    --topic-arn "${TOPIC_ARN}" \
    --attribute-name Policy \
    --attribute-value "${POLICY}"
[ $? == 0 ] || fail 2 "Failed to set topic policy"

awslocal sns get-topic-attributes --topic-arn "${TOPIC_ARN}" --query Attributes.Policy --output text

echo "Policy added to topic ${TOPIC_NAME} successfully"
