package com.makerju.makershop;

import java.util.List;
import org.apache.ibatis.annotations.*;

@Mapper
interface MemberMapper {
    record Member(long id, String email, String hash, String nickname, String role, long version) {}
    record Event(long id, Long actor, String action, String time) {}

    String SELECT = "SELECT id, email, password_hash, nickname, role, session_version FROM member ";
    @Select(SELECT + "WHERE email=#{email}")
    Member byEmail(String email);

    @Select(SELECT + "WHERE id=#{id}")
    Member byId(long id);

    @Insert("""
        INSERT INTO member(email,password_hash,nickname,verified_at,policy_version,agreed_at)
        VALUES(#{email},#{hash},#{nickname},UTC_TIMESTAMP(),'2026-12-18',UTC_TIMESTAMP())
        """)
    void signup(String email, String hash, String nickname);

    @Insert("INSERT INTO member(email,password_hash,nickname,role) VALUES(#{email},#{hash},'운영자','ADMIN')")
    void bootstrap(String email, String hash);

    @Update("UPDATE member SET verified_at=COALESCE(verified_at,UTC_TIMESTAMP()) WHERE id=#{id}")
    void verify(long id);

    @Update("UPDATE member SET nickname=#{nickname} WHERE id=#{id} AND session_version=#{version}")
    int nickname(long id, long version, String nickname);

    @Update("""
        UPDATE member SET password_hash=#{hash}, session_version=session_version+1
        WHERE id=#{id} AND session_version=#{version}
        """)
    int password(long id, long version, String hash);

    @Delete("DELETE FROM member WHERE id=#{id} AND session_version=#{version} AND role='MEMBER'")
    int withdraw(long id, long version);

    @Insert("INSERT INTO audit_log(member_id,action,occurred_at) VALUES(#{id},#{action},UTC_TIMESTAMP())")
    void audit(Long id, String action);

    @Select("""
        SELECT id,member_id,action,DATE_FORMAT(occurred_at,'%Y-%m-%dT%H:%i:%sZ')
        FROM audit_log ORDER BY id DESC LIMIT 100
        """)
    List<Event> events();

    @Select("SELECT COUNT(*) FROM member WHERE role='MEMBER'")
    long memberCount();
}
