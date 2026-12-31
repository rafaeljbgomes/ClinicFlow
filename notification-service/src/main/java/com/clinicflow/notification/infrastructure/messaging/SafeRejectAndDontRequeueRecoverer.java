package com.clinicflow.notification.infrastructure.messaging;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.slf4j.MDC;
import org.springframework.amqp.AmqpRejectAndDontRequeueException;
import org.springframework.amqp.core.Message;
import org.springframework.amqp.core.MessageProperties;
import org.springframework.amqp.rabbit.retry.MessageRecoverer;

import java.nio.charset.StandardCharsets;

final class SafeRejectAndDontRequeueRecoverer implements MessageRecoverer {
    private static final Logger log = LoggerFactory.getLogger(SafeRejectAndDontRequeueRecoverer.class);
    private final String service;

    SafeRejectAndDontRequeueRecoverer(String service) {
        this.service = service;
    }

    @Override
    public void recover(Message message, Throwable cause) {
        MessageProperties properties = message.getMessageProperties();
        String correlationId = correlationId(properties);
        // The consumer has already cleared its MDC by the time retries are exhausted.
        if (correlationId != null) {
            MDC.put("correlation.id", correlationId);
        }
        try {
            log.error(
                    "consumer_retry_exhausted service={} routing_key={} message_id={} correlation_id={} cause_type={}",
                    service,
                    properties.getReceivedRoutingKey(),
                    properties.getMessageId(),
                    correlationId,
                    cause.getClass().getSimpleName());
        } finally {
            MDC.remove("correlation.id");
        }
        throw new AmqpRejectAndDontRequeueException("Consumer retry exhausted", cause);
    }

    // Publishers send the id in this header; the AMQP correlationId property is never set.
    private static String correlationId(MessageProperties properties) {
        Object header = properties.getHeaders().get("X-Correlation-Id");
        if (header == null) {
            return null;
        }
        return header instanceof byte[] bytes ? new String(bytes, StandardCharsets.UTF_8) : header.toString();
    }
}
