package com.islamic.tv.sanctuary;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.content.Context;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.provider.OpenableColumns;

import java.io.File;
import java.io.FileNotFoundException;

/** Only the verified, atomically published APK is visible to the system installer. */
public final class ApkFileProvider extends ContentProvider {
    static final Uri URI = Uri.parse("content://com.islamic.tv.sanctuary.ota/update.apk");
    static final String MIME = "application/vnd.android.package-archive";

    static File verifiedFile(Context context) {
        return new File(new File(context.getCacheDir(), "ota"), OtaRelease.APK);
    }

    @Override public boolean onCreate() { return true; }

    @Override public ParcelFileDescriptor openFile(Uri uri, String mode) throws FileNotFoundException {
        if (!URI.equals(uri) || !"r".equals(mode)) throw new FileNotFoundException("Invalid request");
        File file = verifiedFile(getContext());
        if (!file.isFile()) throw new FileNotFoundException("Update unavailable");
        return ParcelFileDescriptor.open(file, ParcelFileDescriptor.MODE_READ_ONLY);
    }

    @Override public String getType(Uri uri) { return URI.equals(uri) ? MIME : null; }

    @Override public Cursor query(Uri uri, String[] projection, String selection,
            String[] selectionArgs, String order) {
        File file = verifiedFile(getContext());
        if (!URI.equals(uri) || !file.isFile()) return null;
        if (projection == null) {
            projection = new String[]{OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE};
        }
        MatrixCursor cursor = new MatrixCursor(projection, 1);
        MatrixCursor.RowBuilder row = cursor.newRow();
        for (String column : projection) {
            if (OpenableColumns.DISPLAY_NAME.equals(column)) row.add(OtaRelease.APK);
            else if (OpenableColumns.SIZE.equals(column)) row.add(file.length());
            else row.add(null);
        }
        return cursor;
    }

    @Override public Uri insert(Uri uri, ContentValues values) { throw new UnsupportedOperationException(); }
    @Override public int delete(Uri uri, String where, String[] args) { throw new UnsupportedOperationException(); }
    @Override public int update(Uri uri, ContentValues values, String where, String[] args) {
        throw new UnsupportedOperationException();
    }
}
