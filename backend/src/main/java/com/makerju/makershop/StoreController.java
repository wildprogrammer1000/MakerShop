package com.makerju.makershop;

import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Select;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

@Mapper
interface StoreMapper {
    @Select("SELECT store_name, announcement FROM store_settings WHERE id = 1")
    StoreController.Store current();
}

@RestController
public class StoreController {
    public record Store(String name, String announcement) {}
    private final StoreMapper mapper;

    StoreController(StoreMapper mapper, @Value("${makershop.admin-email}") String adminEmail) {
        if (adminEmail.isBlank()) throw new IllegalArgumentException("ADMIN_EMAIL required");
        this.mapper = mapper;
    }

    @GetMapping("/api/store")
    public Store store() {
        return mapper.current();
    }
}
