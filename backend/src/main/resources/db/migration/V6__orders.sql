ALTER TABLE sku ADD reserved INT NOT NULL DEFAULT 0, ADD CHECK (reserved BETWEEN 0 AND stock);

CREATE TABLE address (
    id BIGINT PRIMARY KEY AUTO_INCREMENT,
    member_id BIGINT NOT NULL REFERENCES member(id) ON DELETE CASCADE,
    recipient VARCHAR(40) NOT NULL,
    phone VARCHAR(20) NOT NULL,
    postcode CHAR(5) NOT NULL,
    street VARCHAR(180) NOT NULL,
    detail VARCHAR(120) NOT NULL,
    is_default BOOLEAN NOT NULL,
    default_owner BIGINT GENERATED ALWAYS AS (IF(is_default,member_id,NULL)) STORED UNIQUE
);

CREATE TABLE orders (
    number CHAR(32) PRIMARY KEY,
    member_id BIGINT REFERENCES member(id) ON DELETE SET NULL,
    customer_scope VARCHAR(70) NOT NULL,
    request_key CHAR(36) NOT NULL,
    fingerprint CHAR(64) NOT NULL,
    buyer VARCHAR(40) NOT NULL,
    email VARCHAR(254) NOT NULL,
    recipient VARCHAR(40) NOT NULL,
    phone VARCHAR(20) NOT NULL,
    postcode CHAR(5) NOT NULL,
    street VARCHAR(180) NOT NULL,
    detail VARCHAR(120) NOT NULL,
    note VARCHAR(200) NOT NULL,
    subtotal BIGINT NOT NULL CHECK (subtotal > 0),
    shipping INT NOT NULL CHECK (shipping >= 0),
    status ENUM('PENDING','EXPIRED') NOT NULL DEFAULT 'PENDING',
    created_at DATETIME(3) NOT NULL,
    expires_at DATETIME(3) NOT NULL,
    UNIQUE(customer_scope,request_key),
    INDEX(status,expires_at), INDEX(member_id,created_at), INDEX(created_at)
);
CREATE TABLE order_item (
    order_number CHAR(32) NOT NULL REFERENCES orders(number),
    sku_id BIGINT NOT NULL REFERENCES sku(id),
    name VARCHAR(120) NOT NULL,
    label VARCHAR(80) NOT NULL,
    unit_price INT NOT NULL CHECK (unit_price > 0),
    quantity INT NOT NULL CHECK (quantity > 0),
    PRIMARY KEY(order_number,sku_id)
);
CREATE TABLE stock_reservation (
    order_number CHAR(32) NOT NULL,
    sku_id BIGINT NOT NULL,
    released_at DATETIME(3),
    PRIMARY KEY(order_number,sku_id),
    FOREIGN KEY(order_number,sku_id) REFERENCES order_item(order_number,sku_id)
);
