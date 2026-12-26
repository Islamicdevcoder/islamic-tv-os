#!/usr/bin/env python3
"""Exercise the phone's real generated picker and Android TV input with disposable, offline fixtures."""
import argparse
import base64
import json
import mimetypes
import os
from pathlib import Path
import subprocess
import tempfile
from urllib.parse import urlsplit
import xml.etree.ElementTree as ET

from qa_contrast import find_chrome
from qa_full_matrix import browser, CDP, TV_STUBS
from build_android_tv import TV_BOOTSTRAP
from build_android_apk import stage_assets

ROOT = Path(__file__).resolve().parents[1]
PHONE = ROOT / 'android-app'
SRC = PHONE / 'src/com/islamic/tv/remote'
THEMES = ['royal-navy', 'andalus-sand', 'madinah-emerald', 'makkah-kiswah', 'damascus-teal']


def run(args):
    subprocess.run(args, check=True, creationflags=subprocess.CREATE_NO_WINDOW if os.name == 'nt' else 0)


def generate(out):
    words = {}
    for xml in (PHONE / 'res').glob('values*/native.xml'):
        table = {s.get('name'): s.text.replace("\\'", "'") for s in ET.parse(xml).findall('string')}
        words[table['lang']] = table
    assert len(words) == 15 and all(w.keys() == words['en'].keys() for w in words.values())
    keys = list(words['en'])
    java = 'package com.islamic.tv.remote;\nclass R {static class string {\n'
    java += ''.join('static final int %s=%d;\n' % (k, i) for i, k in enumerate(keys)) + '}}\n'
    activity = (SRC / 'MainActivity.java').read_text(encoding='utf-8')
    start = activity.index('private static String addressField(')
    java += 'class Render { ' + activity[start:activity.index('\n    }', start) + 6]
    java += """public static void main(String[] args) throws Exception {
        if (!TvTarget.matches("", null) || TvTarget.matches("a","b") || TvTarget.matches("a",null)
                || !TvTarget.matches("a","A") || TvTarget.moved("a","a",false)
                || TvTarget.moved("a","b",true) || !TvTarget.moved("a","a",true)
                || TvTarget.onlyChoice("saved",1,1) || TvTarget.onlyChoice("",2,1)
                || TvTarget.onlyChoice("",1,0) || !TvTarget.onlyChoice("",1,1)) throw new AssertionError();
        java.nio.file.Files.writeString(java.nio.file.Path.of(args[0],"origin.txt"),TvTarget.SELECT_ORIGIN);
    """
    for w in words.values():
        data = ','.join(json.dumps(w[k], ensure_ascii=False) for k in keys)
        java += '{String[] dict={' + data + '};\n'
        java += '''java.util.function.IntFunction<String> text=i->dict[i];
        String saved=PairingPage.savedTv(text,dict[0].equals("ar")?"غرفة المعيشة":"Living room","192.0.2.5","021122334455");
        java.nio.file.Files.writeString(java.nio.file.Path.of(args[0],dict[0]+"-retry.html"),
            PairingPage.search(text,"royal-navy",text.apply(R.string.tv_unreachable),
                PairingPage.savedTv(text,"TV","192.0.2.8",""),addressField("192.0.2.8"),false));
        for(String theme:java.util.Arrays.copyOfRange(args,1,args.length)) java.nio.file.Files.writeString(java.nio.file.Path.of(
            args[0],dict[0]+"-"+theme+".html"),PairingPage.search(text,theme,"",saved,addressField(""),true));
        }\n'''
    (out / 'Render.java').write_text(java + '}}\n', encoding='utf-8')
    run(['javac', '--release', '11', '-encoding', 'UTF-8', '-d', out, SRC / 'PairingPage.java', SRC / 'TvTarget.java', out / 'Render.java'])
    run(['java', '-cp', out, 'com.islamic.tv.remote.Render', out, *THEMES])
    print('PASS saved TV identity and automatic selection policy')
    return words


class Offline(CDP):
    def offline(self):
        self.call('Network.setCacheDisabled', cacheDisabled=True)
        self.call('Fetch.enable', patterns=[{'urlPattern': '*'}])

    def intercept(self, p):
        url = urlsplit(p['request']['url'])
        name = url.path.lstrip('/')
        source = None
        if url.hostname == 'offline.invalid' and '..' not in name:
            if not name:
                source = self.page
            elif name in ('jsQR.js', 'pair.js'):
                source = PHONE / name
            elif name.startswith(('css/', 'assets/fonts/')):
                source = ROOT / 'app' / name
        elif url.hostname == 'phone.invalid' and '..' not in name and ':' not in name:
            source = self.phone / name
        elif url.hostname == '192.0.2.20' and name == 'customize':
            source = self.page
        elif url.hostname == 'launcher.invalid' and '..' not in name and ':' not in name:
            source = ROOT / 'app' / name
        params = {'requestId': p['requestId']}
        if source and source.is_file():
            method = 'Fetch.fulfillRequest'
            mime = 'application/javascript' if source.suffix == '.js' else mimetypes.guess_type(str(source))[0] or 'application/octet-stream'
            params.update(responseCode=200, body=base64.b64encode(source.read_bytes()).decode(),
                          responseHeaders=[{'name': 'Content-Type', 'value': mime},
                                           {'name': 'Cache-Control', 'value': 'no-store'}])
        else:
            method = 'Fetch.failRequest'
            params['errorReason'] = 'InternetDisconnected'
        self.ws.send(json.dumps(dict(id=-1, method=method, params=params)))


def picker(c, out, lang, theme, width=390, height=844):
    c.page = out / f'{lang}-{theme}.html'
    c.call('Emulation.setDeviceMetricsOverride', width=width, height=height, mobile=True, deviceScaleFactor=1)
    url = 'https://offline.invalid/?' + c.page.stem
    c.call('Page.navigate', url=url)
    c.wait('location.href===' + json.dumps(url))
    c.wait('!!window.__pairBack && document.readyState==="complete" && document.documentElement.lang===' + json.dumps(lang))
    c.js('document.fonts.ready.then(()=>true)')


def shots(c, out, label):
    for lang, theme in [('ar', THEMES[0]), ('en', THEMES[1])]:
        picker(c, out, lang, theme, 360, 740)
        c.js("""__tv({ip:'192.0.2.7',name:document.documentElement.lang==='ar'?'غرفة النوم':'Bedroom',paired:true,awake:true});
                __scanned(["192.0.2.7"]); document.querySelector('#other').open=true;""")
        c.js('document.fonts.ready.then(()=>true)')
        (out / f'{label}-{lang}.png').write_bytes(base64.b64decode(c.call('Page.captureScreenshot')['data']))
        assert c.js('document.body.scrollWidth<=360')
        c.js('document.querySelector("#other").open=false;__scanned([])')
        assert not c.js('document.querySelectorAll(".found").length')
        c.js("document.querySelector('.manual').open=true")
        assert c.js('__pairBack() && !__pairBack()')


def check_picker(c, out, words):
    for i, lang in enumerate(sorted(words)):
        theme = THEMES[i % len(THEMES)]
        picker(c, out, lang, theme, 320, 600)
        assert c.js('document.documentElement.dir') == ('rtl' if lang in ('ar', 'ur', 'fa') else 'ltr')
        assert c.js('document.documentElement.dataset.theme') == theme
        assert c.js('document.querySelector("#ip").labels[0].textContent') == words[lang]['tv_address']
        assert c.js("""__scanned([]);
            document.querySelector('#other').open && __canAutoConnect() &&
            document.documentElement.scrollWidth<=320 &&
            [...document.querySelectorAll('button')].every(b=>b.offsetHeight>=48 && b.scrollWidth<=b.clientWidth+1)"""), lang
        assert c.js("""__tv({ip:'192.0.2.5',name:'TV',blocked:true,awake:true});
            __scanned(['192.0.2.5']); document.querySelector('.found').click();
            actions.length===0 && document.querySelector('.tv-row').hidden""")
        assert c.js("""__scanned([]); !document.querySelector('.tv-row').hidden""")
        assert c.js("""document.querySelector('.wake-btn').click(); __onWakeTimeout('192.0.2.9');
            document.querySelector('.wake-btn').disabled""")
        assert c.js("""__onWakeTimeout('192.0.2.5'); !document.querySelector('.wake-btn').disabled""")
        assert c.js("""document.querySelector('#ip').focus(); document.querySelector('#ip').value=' ١٩٢.۰.۲.٧ ';
            document.querySelector('#ip').dispatchEvent(new KeyboardEvent('keydown',{key:'Enter'}));
            !__canAutoConnect() && actions.join(',')==='192.0.2.5,192.0.2.7'""")
    print('PASS picker layout, labels, blocked, disappearance, wake, retry and digits', len(words), 'languages')
    for lang in ('ar', 'en'):
        picker(c, out, lang, 'retry')
        assert c.js("""document.querySelector('#watch').hidden && document.querySelector('#ip').value==='192.0.2.8'""")
        assert c.js("document.querySelector('.wake-btn').textContent") == words[lang]['retry']
        assert c.js("document.querySelector('.wake-btn').click(); actions.join(',')==='192.0.2.8'")
        picker(c, out, lang, THEMES[0])
        assert c.js("""document.querySelector('.wake-btn').click();__onWakeCancelled('192.0.2.5');
            !document.querySelector('.wake-btn').disabled && document.querySelector('#watch').hidden""")
        assert c.js("""actions.length=0;document.querySelector('.wake-btn').click();document.querySelector('summary').click();
            !!window.manualChoice && !document.querySelector('.wake-btn').disabled && !__canAutoConnect()""")
        assert c.js("""__tv({ip:'192.0.2.9',name:'TV',awake:true});
            __tv({ip:'192.0.2.9',name:'New TV',awake:true});__scanned(['192.0.2.9']);
            document.querySelector('.found').click();
            document.querySelectorAll('.found').length===1 && actions.join(',')==='192.0.2.5,192.0.2.9'""")
    print('PASS no-MAC retry, cancel wake and select another TV')
    picker(c, out, 'ar', THEMES[0])
    c.js("""window.stopped=0;
        Object.defineProperty(navigator,'mediaDevices',{value:{getUserMedia:()=>new Promise(r=>window.grant=r)}});
        document.querySelector('#other').open=true; document.querySelector('#qr').click()""")
    assert c.js("""!__canAutoConnect() && __pairBack() && document.querySelector('#camera').hidden""")
    c.js("""grant({getTracks:()=>[{stop:()=>stopped++}]})""")
    c.wait('stopped===1')
    assert c.js("""__pairBack() && !__pairBack()""")
    print('PASS Back during camera permission request stops late stream')
    for lang in ('ar', 'en'):
        picker(c, out, lang, THEMES[0])
        c.js("""Object.defineProperty(navigator,'mediaDevices',{value:{getUserMedia:()=>Promise.reject(new Error())}});
            document.querySelector('#other').open=true; document.querySelector('#qr').click()""")
        c.wait("document.querySelector('#camera').hidden && !document.querySelector('#st').hidden")
        assert c.js("document.querySelector('#st').textContent") == words[lang]['camera_failed']
        assert c.js("""document.querySelector('#ip').value='192.0.2.6';document.querySelector('#connect').click();
            actions.join(',')==='192.0.2.6'""")
    print('PASS localized camera denial and manual fallback in Arabic and English')


def phone(c, out):
    c.phone = stage_assets(Path(out) / 'www')
    c.call('Emulation.setDeviceMetricsOverride', width=390, height=844, mobile=True, deviceScaleFactor=1)
    c.call('Emulation.setTouchEmulationEnabled', enabled=True, maxTouchPoints=5)
    init = c.call('Page.addScriptToEvaluateOnNewDocument', source="""
        window.paired=false;window.opens=0;
        window.IslamicAndroid={hasPairedTv:()=>paired,openTvMode:()=>opens++,
            openTvIntent:value=>window.intent=value,setSanctuaryAppearance:(...args)=>window.look=args};
    """)
    for lang, theme in [('ar', THEMES[0]), ('en', THEMES[1])]:
        url = f'https://phone.invalid/index.html?demo=1&lang={lang}&theme={theme}'
        c.call('Page.navigate', url=url)
        c.wait('location.href===' + json.dumps(url) +
               ' && window.PhoneShell && PhoneShell.active() && !!window.look && !!document.querySelector(".pn-h-tv")', seconds=20)
        assert c.js("document.querySelector('.pn-h-tv').offsetWidth>0 && !document.querySelector('#phone-connect').offsetWidth")
        assert c.js("document.querySelector('.pn-h-tv').click(); opens===0 && window.intent==='tab=remote'")
        assert c.js('look[2]') == ('rtl' if lang == 'ar' else 'ltr')
        assert c.js('look[1]') == (theme == 'andalus-sand')
        c.js("paired=true;syncPhoneMode();document.dispatchEvent(new Event('visibilitychange'))")
        c.wait("document.querySelector('.pn-h-tv').classList.contains('is-paired')")
        assert c.js("PhoneShell.openTv('tab=settings&theme=royal-navy');window.intent==='tab=settings&theme=royal-navy'")
        c.js("PhoneShell.tab('quran');document.querySelector('#pn-quran .pn-tvchip').click()")
        assert c.js("opens===0 && window.intent==='tab=remote'")
        assert c.js("delete IslamicAndroid.openTvIntent; PhoneShell.openTv(); opens===1")
        print('PASS bundled phone Home and Quran remote, pairing indicator, appearance and settings handoff', lang)
    c.call('Page.removeScriptToEvaluateOnNewDocument', identifier=init['identifier'])
    c.call('Emulation.setTouchEmulationEnabled', enabled=False)


def studio(c, out):
    page = (ROOT / 'server/customize.html').read_text(encoding='utf-8')
    guard = (PHONE / 'studio-storage.js').read_text(encoding='utf-8')
    select = (out / 'origin.txt').read_text(encoding='utf-8')
    init = c.call('Page.addScriptToEvaluateOnNewDocument', source="""
        window.contacts=[];window.commands=[];window.states=[];
        window.EventSource=undefined;
        const ids={'192.0.2.20':'abcdefabcdef','192.0.2.21':'fedcbafedcba'};
        const fixture=String(1000+Math.floor(Math.random()*9000));
        for (const [host,id] of Object.entries(ids)) localStorage.setItem('itv.pairedBase.'+id,'http://'+host+':8085');
        window.AndroidBridge={isNative:()=>true,saveKnownTvs:s=>window.rooms=JSON.parse(s),showPhoneApp:()=>{},
            getSavedPinForHost:(base,id)=>ids[new URL(base).hostname]===id ? fixture : ''};
        localStorage.setItem('itv.fleet.v1',JSON.stringify({activeId:'peer',tvs:[
            {id:'origin',name:'Living room',ip:'192.0.2.20',port:8085},
            {id:'peer',name:'Bedroom',ip:'192.0.2.21',port:8085}]}));
        window.fetch=async (url,opts={})=>{
            const u=new URL(url,location.href), deviceId=ids[u.hostname];
            let data={ok:true};
            if(u.pathname==='/api/health'){
                contacts.push(u.hostname);
                data={ok:true,tv:true,audioBackend:'pulse-pcm',version:'0.0.0',deviceId,awake:true,pair:1};
            }
            if(u.pathname.startsWith('/api/remote/') && opts.headers['X-Studio-Pin']!==fixture)
                return new Response('{}',{status:401});
            if(u.pathname==='/api/remote/state'){
                states.push(u.hostname);
                data={ok:true,tv:{deviceId},volume:{level:20,muted:false},settings:{lang:'en'}};
            }
            if(u.pathname==='/api/remote/action'){
                commands.push([u.hostname,opts.method,JSON.parse(opts.body)]);
                data={ok:true,level:23,muted:false};
            }
            return new Response(JSON.stringify(data));
        };
    """)
    for explicit, ip in [(False, '192.0.2.21'), (True, '192.0.2.20')]:
        c.page = out / 'studio.html'
        c.page.write_text('<!doctype html><script>' + guard + '</script>' + (select if explicit else '') + page,
                          encoding='utf-8')
        url = 'http://192.0.2.20:8085/customize?case=' + str(explicit)
        c.call('Page.navigate', url=url)
        c.wait('location.href===' + json.dumps(url) + ' && window.contacts && contacts.length>0')
        assert c.js('contacts[0]') == ip, c.js('contacts')
        c.wait('states.length>0')
        assert c.js('states[0]') == ip
        assert c.js("rooms.length===2 && rooms.every(t=>!('pin' in t)) && !!window.__tvBack")
        assert c.js("window.__tvVolumeDelta(3)")
        c.wait('commands.length>0')
        assert c.js('commands') == [[ip, 'POST', {'action': 'volume', 'delta': 3}]]
    c.call('Page.removeScriptToEvaluateOnNewDocument', identifier=init['identifier'])
    print('PASS Studio health, paired state and volume command restore peer on reopen and select origin on tap')


def tv(c):
    c.call('Emulation.setDeviceMetricsOverride', width=1280, height=720, mobile=False, deviceScaleFactor=1)
    c.call('Page.addScriptToEvaluateOnNewDocument', source=TV_BOOTSTRAP + TV_STUBS['android-tv'])
    for lang in ('ar', 'en'):
        url = 'https://launcher.invalid/index.html?demo=1&lang=' + lang + '&qa=tv#scholars'
        c.call('Page.navigate', url=url)
        c.wait('location.href===' + json.dumps(url) + ' && !!document.querySelector("#sl-q") && window.__ISLAMIC_APP__.v53.ready()', seconds=20)
        c.js((ROOT / 'android-tv-app/tv-input.js').read_text(encoding='utf-8'))
        assert c.js("""window.press=k=>{const home=dispatchTvKey(k,true,false);dispatchTvKey(k,false,false);return home};
            window.field=document.querySelector('#sl-q');field.focus();
            !press(27) && document.activeElement!==field && document.querySelector('#stage').dataset.room==='youtube'""")
        # Scholars deliberately returns focus to its dock tab before leaving the room.
        assert c.js("""!press(27) && !!document.querySelector('.dock-tab.is-focused') &&
            !press(27) && document.querySelector('#stage').dataset.room==='home' && press(27)""")
        assert c.js("""press(403);!!document.querySelector('#night-dim-overlay.is-open') && !press(27) && press(27)""")
        assert c.js("""dispatchTvKey(40,true,true); const repeat=document.querySelector('#stage').classList.contains('is-repeat');
            dispatchTvKey(40,false,false);repeat&&!document.querySelector('#stage').classList.contains('is-repeat')""")
        print('PASS actual launcher search, Back, Night Dim and D-pad', lang)
        result = c.js("""window.counts={};
            window.addEventListener('keydown', e=>{counts[e.keyCode]=(counts[e.keyCode]||0)+1;e.stopImmediatePropagation()},true);
            [13,19,179,412,413,415,417,403,404,405,406].forEach(k=>{
                dispatchTvKey(k,true,false);dispatchTvKey(k,true,true);dispatchTvKey(k,false,false)});
            counts""")
        assert len(result) == 11 and all(n == 1 for n in result.values()), result
        assert c.js("""const stage=document.querySelector('#stage');stage.classList.add('is-repeat');
            window.dispatchEvent(new Event('blur'));!stage.classList.contains('is-repeat')""")
        print('PASS held media, OK, colour buttons and lost keyup', lang)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--out', type=Path, default=ROOT / '.qa/android-flow')
    out = parser.parse_args().out.resolve()
    out.mkdir(parents=True, exist_ok=True)
    words = generate(out)
    with browser(find_chrome(), out, offline=True, client_class=Offline) as c:
        c.call('Page.addScriptToEvaluateOnNewDocument', source="""
            window.actions=[];
            window.AndroidBridge={connectIp:ip=>actions.push(ip),chooseManually:()=>window.manualChoice=true,
                wakeAndConnect:(m,ip)=>{actions.push(ip);return true}};
        """)
        shots(c, out, 'after')
        check_picker(c, out, words)
        with tempfile.TemporaryDirectory(dir=out, prefix='phone-') as stage:
            phone(c, stage)
        studio(c, out)
        tv(c)
