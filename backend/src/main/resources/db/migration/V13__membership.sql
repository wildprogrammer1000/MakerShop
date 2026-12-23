ALTER TABLE member ADD suspended BOOLEAN NOT NULL DEFAULT FALSE,
 ADD google_subject VARCHAR(255) CHARACTER SET ascii COLLATE ascii_bin UNIQUE;
CREATE TABLE wishlist (
 member_id BIGINT NOT NULL REFERENCES member(id) ON DELETE CASCADE,
 product_id BIGINT NOT NULL REFERENCES product(id) ON DELETE CASCADE,
 created_at DATETIME(3) NOT NULL, PRIMARY KEY(member_id,product_id)
);
CREATE TABLE review (
 id BIGINT PRIMARY KEY AUTO_INCREMENT,
 member_id BIGINT NOT NULL REFERENCES member(id) ON DELETE CASCADE,
 order_number CHAR(32) NOT NULL, sku_id BIGINT NOT NULL,
 stars INT NOT NULL CHECK(stars BETWEEN 1 AND 5), body VARCHAR(1000) NOT NULL, photo VARCHAR(160),
 hidden BOOLEAN NOT NULL DEFAULT FALSE, created_at DATETIME(3) NOT NULL,
 UNIQUE(order_number,sku_id), FOREIGN KEY(order_number,sku_id) REFERENCES order_item(order_number,sku_id)
);
CREATE TABLE bulletin (
 id BIGINT PRIMARY KEY AUTO_INCREMENT, kind ENUM('NOTICE','FAQ') NOT NULL,
 title VARCHAR(120) NOT NULL, body TEXT NOT NULL, published BOOLEAN NOT NULL, updated_at DATETIME NOT NULL
);
CREATE TABLE coupon (
 id BIGINT PRIMARY KEY AUTO_INCREMENT, title VARCHAR(80) NOT NULL, amount INT NOT NULL CHECK(amount>0),
 minimum INT NOT NULL CHECK(minimum>=0), expires DATE NOT NULL
);
CREATE TABLE issued_coupon (
 id BIGINT PRIMARY KEY AUTO_INCREMENT, coupon_id BIGINT NOT NULL REFERENCES coupon(id),
 member_id BIGINT NOT NULL REFERENCES member(id) ON DELETE CASCADE,
 order_number CHAR(32) UNIQUE REFERENCES orders(number), UNIQUE(coupon_id,member_id)
);
CREATE TABLE point_ledger (
 id BIGINT PRIMARY KEY AUTO_INCREMENT, member_id BIGINT NOT NULL REFERENCES member(id) ON DELETE CASCADE,
 delta BIGINT NOT NULL CHECK(delta<>0), reason VARCHAR(120) NOT NULL,
 reference_key VARCHAR(100) NOT NULL, created_at DATETIME(3) NOT NULL, expires_at DATETIME(3),
 UNIQUE(member_id,reference_key), INDEX(member_id,expires_at)
);
ALTER TABLE orders ADD coupon_discount BIGINT NOT NULL DEFAULT 0, ADD points_used BIGINT NOT NULL DEFAULT 0,
 ADD CHECK (coupon_discount>=0 AND points_used>=0 AND coupon_discount+points_used<subtotal);
ALTER TABLE claim ADD point_credit BIGINT NOT NULL DEFAULT 0, ADD reward_debit BIGINT NOT NULL DEFAULT 0,
 ADD restore_coupon BOOLEAN NOT NULL DEFAULT FALSE;
