package com.clinicflow.clinical.infrastructure.messaging;

import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.springframework.amqp.core.Binding;
import org.springframework.amqp.core.Queue;
import org.springframework.amqp.core.TopicExchange;
import org.springframework.amqp.rabbit.connection.CachingConnectionFactory;
import org.springframework.amqp.rabbit.core.RabbitAdmin;
import org.springframework.amqp.rabbit.core.RabbitTemplate;
import org.testcontainers.rabbitmq.RabbitMQContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

import static org.assertj.core.api.Assertions.assertThat;

@Testcontainers
class RabbitConfigIT {
    private static final String EXCHANGE = "test.therapy.events";
    private static final String DLX = "test.therapy.dlx";
    private static final String QUEUE = "test.clinical.queue";
    private static final String DLQ = "test.clinical.dlq";
    private static final String FAILED_ROUTING_KEY = "clinical.failed";

    @Container
    static final RabbitMQContainer RABBITMQ =
            new RabbitMQContainer(org.testcontainers.utility.DockerImageName
                    .parse("rabbitmq:4.4.2-management-alpine@sha256:edcee80e7b2a6c010fcd8b243e3b70b92fa1f2785abcaac73d54cee3f2028d3b")
                    .asCompatibleSubstituteFor("rabbitmq"));

    private static CachingConnectionFactory connectionFactory;
    private static RabbitTemplate rabbitTemplate;

    @BeforeAll
    static void configureBroker() {
        connectionFactory = new CachingConnectionFactory(RABBITMQ.getHost(), RABBITMQ.getAmqpPort());
        connectionFactory.setUsername(RABBITMQ.getAdminUsername());
        connectionFactory.setPassword(RABBITMQ.getAdminPassword());
        RabbitConfig config = new RabbitConfig();
        TopicExchange exchange = config.clinicflowExchange(EXCHANGE);
        TopicExchange dlx = config.deadLetterExchange(DLX);
        Queue queue = config.clinicalQueue(QUEUE, DLX, FAILED_ROUTING_KEY);
        Queue dlq = config.clinicalDlq(DLQ);
        Binding completed = config.clinicalCompletedBinding(queue, exchange);
        Binding deadLetter = config.clinicalDeadLetterBinding(dlq, dlx, FAILED_ROUTING_KEY);
        RabbitAdmin admin = new RabbitAdmin(connectionFactory);
        admin.declareExchange(exchange);
        admin.declareExchange(dlx);
        admin.declareQueue(queue);
        admin.declareQueue(dlq);
        admin.declareBinding(completed);
        admin.declareBinding(deadLetter);
        rabbitTemplate = new RabbitTemplate(connectionFactory);
    }

    @AfterAll
    static void closeConnection() {
        if (connectionFactory != null) {
            connectionFactory.destroy();
        }
    }

    @Test
    void routesCompletedAppointmentEventsToClinicalQueue() {
        // Act
        rabbitTemplate.convertAndSend(EXCHANGE, "appointment.completed", "completed");

        // Assert
        assertThat(rabbitTemplate.receiveAndConvert(QUEUE, 5000)).isEqualTo("completed");
    }

    @Test
    void routesClinicalFailuresToDlq() {
        // Act
        rabbitTemplate.convertAndSend(DLX, FAILED_ROUTING_KEY, "clinical-failure");

        // Assert
        assertThat(rabbitTemplate.receiveAndConvert(DLQ, 5000)).isEqualTo("clinical-failure");
    }

    @Test
    void ignoresDeadLettersFromOtherServices() {
        // Act
        rabbitTemplate.convertAndSend(DLX, "notification.failed", "notification-failure");

        // Assert
        assertThat(rabbitTemplate.receive(DLQ, 1000)).isNull();
    }
}
