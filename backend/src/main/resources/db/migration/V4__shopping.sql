CREATE TABLE cart (
    id BIGINT PRIMARY KEY AUTO_INCREMENT,
    member_id BIGINT UNIQUE REFERENCES member(id) ON DELETE CASCADE,
    guest_key CHAR(36) UNIQUE,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CHECK ((member_id IS NULL) <> (guest_key IS NULL)),
    INDEX (updated_at)
);
CREATE TABLE cart_item (
    cart_id BIGINT NOT NULL REFERENCES cart(id) ON DELETE CASCADE,
    sku_id BIGINT NOT NULL REFERENCES sku(id),
    quantity INT NOT NULL CHECK (quantity > 0),
    unit_price INT NOT NULL,
    PRIMARY KEY (cart_id, sku_id)
);
CREATE TABLE shipping_policy (
    id INT PRIMARY KEY,
    fee INT NOT NULL,
    free_from INT NOT NULL
);
INSERT INTO shipping_policy VALUES (1,3000,50000);
CREATE TABLE banner (
    id INT PRIMARY KEY,
    title VARCHAR(60) NOT NULL,
    subtitle VARCHAR(120) NOT NULL,
    product_id BIGINT NULL REFERENCES product(id)
);
INSERT INTO banner VALUES (1,'책상 위의 작은 친구들','매일 눈이 마주치는 나만의 미니 피규어를 찾아보세요.',NULL);
CREATE TABLE product_display (
    product_id BIGINT PRIMARY KEY REFERENCES product(id),
    position_no INT NOT NULL UNIQUE
);
