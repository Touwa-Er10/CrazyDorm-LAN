package com.dorm.lightsout.core;

import java.io.IOException;
import java.io.InputStream;

/** 网页文件从哪里读：安卓上是安装包资源，电脑上测试时是普通目录。 */
public interface Assets {
    /** 找不到时返回 null */
    InputStream open(String path) throws IOException;

    /** 房主自己的安装包，发给还没装的舍友；没有时返回 null */
    java.io.File apk();
}
