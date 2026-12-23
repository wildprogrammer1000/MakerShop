ALTER TABLE orders MODIFY status ENUM('PENDING','EXPIRED','VERIFYING','PAID','FAILED','REFUNDING','CANCELED') NOT NULL DEFAULT 'PENDING';

CREATE TABLE payment (
    id BIGINT PRIMARY KEY AUTO_INCREMENT,
    attempt CHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL UNIQUE,
    order_number CHAR(32) NOT NULL REFERENCES orders(number),
    provider ENUM('LOCAL','TOSS') NOT NULL,
    amount BIGINT NOT NULL CHECK(amount>0),
    pg_key VARCHAR(200) CHARACTER SET ascii COLLATE ascii_bin UNIQUE,
    status ENUM('READY','IN_PROGRESS','UNKNOWN','DONE','FAILED','CANCELING','CANCELED','EXPIRED') NOT NULL,
    method VARCHAR(50),
    reason VARCHAR(160),
    created_at DATETIME(3) NOT NULL,
    updated_at DATETIME(3) NOT NULL,
    next_check DATETIME(3),
    INDEX(order_number,id), INDEX(next_check), INDEX(status,id)
);
CREATE TABLE payment_event (
    id BIGINT PRIMARY KEY AUTO_INCREMENT,
    attempt CHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL REFERENCES payment(attempt),
    event_type VARCHAR(64) NOT NULL,
    occurred_at DATETIME(3) NOT NULL,
    UNIQUE(attempt,event_type)
);
CREATE TABLE refund (
    attempt CHAR(32) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY REFERENCES payment(attempt),
    actor BIGINT REFERENCES member(id) ON DELETE SET NULL,
    reason VARCHAR(160) NOT NULL,
    amount BIGINT NOT NULL CHECK(amount>0),
    requested_at DATETIME(3) NOT NULL,
    completed_at DATETIME(3)
);
