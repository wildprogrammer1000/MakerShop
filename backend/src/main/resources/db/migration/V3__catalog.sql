CREATE TABLE category (
    id BIGINT PRIMARY KEY AUTO_INCREMENT,
    name VARCHAR(60) NOT NULL UNIQUE
);
CREATE TABLE product (
    id BIGINT PRIMARY KEY AUTO_INCREMENT,
    name VARCHAR(120) NOT NULL,
    category_id BIGINT NOT NULL REFERENCES category(id),
    series VARCHAR(80) NOT NULL,
    description TEXT NOT NULL,
    status ENUM('DRAFT','ACTIVE','STOPPED') NOT NULL,
    version INT NOT NULL DEFAULT 1,
    image MEDIUMBLOB
);
CREATE TABLE sku (
    id BIGINT PRIMARY KEY AUTO_INCREMENT,
    product_id BIGINT NOT NULL REFERENCES product(id),
    code VARCHAR(40) CHARACTER SET ascii COLLATE ascii_general_ci NOT NULL UNIQUE,
    label VARCHAR(80) NOT NULL,
    price INT NOT NULL CHECK (price > 0),
    stock INT NOT NULL DEFAULT 0 CHECK (stock BETWEEN 0 AND 1000000),
    revision INT NOT NULL DEFAULT 0
);
CREATE TABLE inventory_movement (
    id BIGINT PRIMARY KEY AUTO_INCREMENT,
    sku_id BIGINT NOT NULL REFERENCES sku(id),
    actor BIGINT NOT NULL REFERENCES member(id),
    previous_stock INT NOT NULL,
    new_stock INT NOT NULL,
    reason VARCHAR(200) NOT NULL,
    occurred_at DATETIME NOT NULL,
    INDEX (sku_id,id)
);
