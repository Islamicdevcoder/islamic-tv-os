package com.islamic.tv.remote;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

public final class BootRescheduleReceiver extends BroadcastReceiver {
    @Override public void onReceive(Context context, Intent intent) {
        PendingResult work = goAsync();
        new Thread(() -> {
            try { AdhanScheduler.rearm(context); }
            finally { work.finish(); }
        }, "AdhanReschedule").start();
    }
}
