package com.clinicflow.notification.infrastructure.messaging;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.slf4j.MDC;
import org.springframework.amqp.AmqpRejectAndDontRequeueException;
import org.springframework.amqp.core.Message;
import org.springframework.amqp.core.MessageBuilder;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;

import java.nio.charset.StandardCharsets;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.catchThrowable;

@ExtendWith(OutputCaptureExtension.class)
class SafeRejectAndDontRequeueRecovererTest {
    private final SafeRejectAndDontRequeueRecoverer recoverer =
            new SafeRejectAndDontRequeueRecoverer("notification-service");

    @AfterEach
    void clearMdc() {
        MDC.clear();
    }

    @Test
    void logsTheCorrelationIdCarriedInTheMessageHeader(CapturedOutput output) {
        // Arrange
        Message message = messageWithCorrelationId("correlation-123");

        // Act
        catchThrowable(() -> recoverer.recover(message, new IllegalStateException("forced")));

        // Assert
        assertThat(output.getOut()).contains("consumer_retry_exhausted").contains("correlation_id=correlation-123");
    }

    @Test
    void decodesACorrelationIdDeliveredAsBytes(CapturedOutput output) {
        // Arrange
        Message message = messageWithCorrelationId("correlation-123".getBytes(StandardCharsets.UTF_8));

        // Act
        catchThrowable(() -> recoverer.recover(message, new IllegalStateException("forced")));

        // Assert
        assertThat(output.getOut()).contains("correlation_id=correlation-123");
    }

    @Test
    void rejectsAMessageWithoutACorrelationId() {
        // Arrange
        Message message = MessageBuilder.withBody(new byte[0]).build();

        // Act
        Throwable thrown = catchThrowable(() -> recoverer.recover(message, new IllegalStateException("forced")));

        // Assert
        assertThat(thrown).isInstanceOf(AmqpRejectAndDontRequeueException.class);
    }

    @Test
    void leavesNoCorrelationIdOnTheListenerThread() {
        // Arrange
        Message message = messageWithCorrelationId("correlation-123");

        // Act
        catchThrowable(() -> recoverer.recover(message, new IllegalStateException("forced")));

        // Assert
        assertThat(MDC.get("correlation.id")).isNull();
    }

    private static Message messageWithCorrelationId(Object correlationId) {
        return MessageBuilder.withBody(new byte[0]).setHeader("X-Correlation-Id", correlationId).build();
    }
}
