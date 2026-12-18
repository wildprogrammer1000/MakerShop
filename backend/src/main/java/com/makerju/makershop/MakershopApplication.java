package com.makerju.makershop;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;

@SpringBootApplication(exclude = org.springframework.boot.security.autoconfigure.UserDetailsServiceAutoConfiguration.class)
public class MakershopApplication {

	public static void main(String[] args) {
		SpringApplication.run(MakershopApplication.class, args);
	}

}
