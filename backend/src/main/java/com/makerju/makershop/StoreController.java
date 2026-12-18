package com.makerju.makershop;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.Schema;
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
    public record Store(
        @Schema(description = "매장 이름", example = "MakerShop") String name,
        @Schema(description = "홈에 표시할 공지", example = "첫 컬렉션을 준비하고 있어요.") String announcement
    ) {}
    private final StoreMapper mapper;

    StoreController(StoreMapper mapper, @Value("${makershop.admin-email}") String adminEmail) {
        if (adminEmail.isBlank()) throw new IllegalArgumentException("ADMIN_EMAIL required");
        this.mapper = mapper;
    }

    @Operation(summary = "매장 정보 조회", description = "로그인 없이 홈 화면에 표시할 매장 이름과 공지를 조회합니다.")
    @GetMapping(value = "/api/store", produces = "application/json")
    public Store store() {
        return mapper.current();
    }
}
