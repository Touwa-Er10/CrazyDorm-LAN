package com.dorm.lightsout.core;

enum Mode {
    DECK, DEVIL, CHAOS, DICE, DICE_WILD, HOLDEM, GOLDEN;

    boolean isDice() {
        return this == DICE || this == DICE_WILD;
    }

    /** 记分的玩法：没有人出局，一手接一手打下去 */
    boolean isMoney() {
        return this == HOLDEM || this == GOLDEN;
    }
}
