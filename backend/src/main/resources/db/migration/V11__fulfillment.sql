CREATE TABLE shipment (
 order_number CHAR(32) PRIMARY KEY REFERENCES orders(number),
 carrier VARCHAR(30) NOT NULL, tracking VARCHAR(32) NOT NULL,
 sent_at DATETIME NOT NULL, delivered_at DATETIME,
 actor BIGINT REFERENCES member(id) ON DELETE SET NULL,
 UNIQUE(carrier,tracking)
);
CREATE TABLE claim (
 id CHAR(32) PRIMARY KEY, order_number CHAR(32) NOT NULL REFERENCES shipment(order_number),
 kind ENUM('RETURN','EXCHANGE') NOT NULL,
 state ENUM('REQUESTED','COLLECTING','INSPECTED','REFUNDING','REFUNDED','RESHIPPED','EXCHANGED','REJECTED','WITHDRAWN') NOT NULL,
 reason VARCHAR(200) NOT NULL, note VARCHAR(200), carrier VARCHAR(30), tracking VARCHAR(32),
 replacement_carrier VARCHAR(30), replacement_tracking VARCHAR(32),
 amount BIGINT NOT NULL DEFAULT 0 CHECK(amount>=0), balance_before BIGINT,
 actor BIGINT REFERENCES member(id) ON DELETE SET NULL,
 created_at DATETIME(3) NOT NULL, updated_at DATETIME(3) NOT NULL, next_check DATETIME,
 INDEX(order_number,created_at), INDEX(state,next_check)
);
CREATE TABLE claim_item (
 claim_id CHAR(32) PRIMARY KEY REFERENCES claim(id),
 sku_id BIGINT NOT NULL REFERENCES sku(id), quantity INT NOT NULL CHECK(quantity>0),
 replacement BIGINT REFERENCES sku(id), restock INT NOT NULL DEFAULT 0 CHECK(restock BETWEEN 0 AND quantity)
);
CREATE TABLE inquiry (
 id CHAR(32) PRIMARY KEY, order_number CHAR(32) NOT NULL REFERENCES orders(number),
 question VARCHAR(1000) NOT NULL, answer VARCHAR(1000),
 created_at DATETIME(3) NOT NULL, answered_at DATETIME,
 actor BIGINT REFERENCES member(id) ON DELETE SET NULL, INDEX(order_number), INDEX(answered_at)
);
CREATE TABLE order_notice (
 id BIGINT PRIMARY KEY AUTO_INCREMENT, order_number CHAR(32) NOT NULL REFERENCES orders(number),
 message VARCHAR(255) NOT NULL, next_send DATETIME DEFAULT CURRENT_TIMESTAMP, attempts INT NOT NULL DEFAULT 0,
 sent_at DATETIME, INDEX(next_send)
);
