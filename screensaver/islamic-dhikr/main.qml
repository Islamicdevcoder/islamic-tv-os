import QtQuick 2.4
import Eos.Window 0.1

WebOSWindow {
    id: win
    width: 1920
    height: 1080
    windowType: "_WEBOS_WINDOW_TYPE_SCREENSAVER"
    appId: "com.webos.app.screensaver"
    title: "Islamic Clock & Dhikr"
    visible: true
    color: "black"

    property int level: __TVWEB_LEVEL__
    property bool hour12: __TVWEB_CLOCK12__
    property color inkGold: level > 0 ? "#e6c267" : "#a88d48"
    property color inkText: level > 0 ? "#e6efe9" : "#8b9891"

    property var adhkar: [
        "سبحان الله وبحمده · سبحان الله العظيم",
        "لا إله إلا الله وحده لا شريك له",
        "اللهم صل وسلم على نبينا محمد",
        "أستغفر الله العظيم وأتوب إليه",
        "لا حول ولا قوة إلا بالله العلي العظيم",
        "الحمد لله رب العالمين",
        "حسبي الله لا إله إلا هو عليه توكلت"
    ]
    property int dhikrIdx: 0
    property string clockStr: ""

    function pad2(n) { return n < 10 ? "0" + n : "" + n; }

    function refreshClock() {
        var d = new Date();
        var h = d.getHours();
        if (hour12) {
            var suf = h >= 12 ? " PM" : " AM";
            h = h % 12 || 12;
            clockStr = pad2(h) + ":" + pad2(d.getMinutes()) + suf;
        } else {
            clockStr = pad2(h) + ":" + pad2(d.getMinutes());
        }
    }

    function drift() {
        dhikrIdx = (dhikrIdx + 1) % adhkar.length;
        var maxX = Math.max(80, win.width - box.width - 140);
        var maxY = Math.max(80, win.height - box.height - 140);
        box.x = 70 + Math.floor(Math.random() * maxX);
        box.y = 70 + Math.floor(Math.random() * maxY);
    }

    Item {
        id: box
        x: 410
        y: 360
        width: 1100
        height: col.height

        Behavior on x { NumberAnimation { duration: 2400; easing.type: Easing.InOutQuad } }
        Behavior on y { NumberAnimation { duration: 2400; easing.type: Easing.InOutQuad } }

        Column {
            id: col
            width: parent.width
            spacing: 26

            Text {
                width: parent.width
                text: win.clockStr
                color: win.inkGold
                font.pixelSize: 164
                font.weight: Font.Light
                horizontalAlignment: Text.AlignHCenter
            }

            Text {
                width: parent.width
                text: win.adhkar[win.dhikrIdx]
                color: win.inkText
                font.pixelSize: 44
                horizontalAlignment: Text.AlignHCenter
                wrapMode: Text.WordWrap
            }
        }
    }

    Timer {
        interval: 1000
        running: true
        repeat: true
        onTriggered: win.refreshClock()
    }

    Timer {
        interval: 45000
        running: true
        repeat: true
        onTriggered: win.drift()
    }

    Component.onCompleted: {
        refreshClock();
    }
}
