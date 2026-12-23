package com.makerju.makershop;

import org.springframework.context.annotation.*;
import org.springframework.scheduling.concurrent.ThreadPoolTaskScheduler;

@Configuration(proxyBeanMethods=false)
class PaymentScheduling {
    @Bean ThreadPoolTaskScheduler noticeScheduler() { return new ThreadPoolTaskScheduler(); }
    // A slow PG lookup must not block stock expiry or guest-cart cleanup.
    @Bean @Primary
    ThreadPoolTaskScheduler taskScheduler() { return new ThreadPoolTaskScheduler(); }
    @Bean
    ThreadPoolTaskScheduler paymentScheduler() { return new ThreadPoolTaskScheduler(); }
}
