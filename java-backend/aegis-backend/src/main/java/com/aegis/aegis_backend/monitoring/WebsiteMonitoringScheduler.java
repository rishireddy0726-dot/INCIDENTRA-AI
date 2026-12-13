package com.aegis.aegis_backend.monitoring;

import org.springframework.scheduling.annotation.EnableScheduling;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.context.annotation.Configuration;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;

@Configuration
@EnableScheduling
@ConditionalOnProperty(
    name = "incidentra.website-monitoring.enabled",
    havingValue = "true",
    matchIfMissing = false
)
public class WebsiteMonitoringScheduler {

    private final WebsiteMonitoringEngine engine;

    public WebsiteMonitoringScheduler(
        WebsiteMonitoringEngine engine) {

        this.engine = engine;
    }

    @Scheduled(
        fixedDelayString = "${incidentra.website-monitoring.scheduler-delay-ms:15000}",
        initialDelay = 15000
    )
    public void monitorWebsites() {
        engine.runDueChecks();
    }
}