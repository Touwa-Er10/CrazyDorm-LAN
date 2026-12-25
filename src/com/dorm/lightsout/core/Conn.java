package com.dorm.lightsout.core;

/** 房间往一个客户端发消息的通道。send 不会阻塞。 */
interface Conn {
    void send(String text);

    void close();
}
