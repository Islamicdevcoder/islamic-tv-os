# Islamic TV OS and Home Assistant

Use **MQTT** for live dashboard entities and control from Home Assistant. Use a **webhook** to start an automation directly from the TV without running a broker. Both can run together. Choose one trigger per action to avoid running it twice.

## MQTT auto-discovery

1. In Home Assistant, install and start the **Mosquitto broker** app (formerly called an add-on), or use an existing MQTT broker. Create a dedicated TV account with a strong password. With the Mosquitto app you can create a non-admin Home Assistant user for the TV.
2. Open **Settings → Devices & services** and configure the **MQTT** integration against the same broker. Leave discovery enabled. The usual discovery prefix is `homeassistant`.
3. In the TV companion's Smart Home settings, enable MQTT and enter the broker's **LAN address**, for example `192.168.1.30`. The TV cannot use Home Assistant's internal add-on hostname or `localhost` to reach another computer. Enter the username and password.
4. Use port **1883** for plain MQTT on a trusted private LAN. For encryption, use **8883** or `mqtts://broker.example.org` and a certificate trusted by the TV that matches the hostname. The TV uses MQTT over TCP, not WebSockets.
5. Save the settings and run **Test MQTT**. Check **Settings → Devices & services → MQTT → Devices** for **Islamic TV**. Discovery and the latest values are retained. The next prayer and audio title depend on the TV having schedule and playback data.
6. For another TV, change **both** the device ID and the base topic before enabling MQTT, for example `bedroom_tv` and `islamic_tv/bedroom`. Each TV needs its own MQTT client ID and command topic. A device name only changes the display label.

The examples below use the default base topic and device ID `islamic_tv`. Look up your actual entity IDs in the device page and substitute them in the YAML. Home Assistant may assign different IDs or keep old names after a rename.

| Entity | Retained topic | Value |
| --- | --- | --- |
| Next Prayer | `islamic_tv/state` | JSON field `nextPrayer` |
| Now Playing | `islamic_tv/state` | JSON field `nowPlaying` |
| Display Mode | `islamic_tv/state` | JSON field `displayMode` is `normal`, `night_dim` or `screen_off` |
| Adhan Active | `islamic_tv/adhan` | `ON` during scheduled Adhan playback, otherwise `OFF` |
| Night Dim Active | `islamic_tv/night_dim` | `ON` only in Night Dim mode |
| Device availability | `islamic_tv/availability` | `online` or `offline` |

**Broker permissions.** Allow this TV to publish to its state and availability topics and to `homeassistant/sensor/islamic_tv/+/config` and `homeassistant/binary_sensor/islamic_tv/+/config`. Adjust the prefix and device ID if changed. For control, allow the TV to subscribe to `islamic_tv/cmd`. Limit publishing there to trusted controllers. Disable commands with `commandsEnabled: false` for a read-only dashboard.

## Direct webhook setup without MQTT

1. In Home Assistant, open **Settings → Automations & scenes → Create automation → Create new automation**. Add a **Webhook** trigger. Copy its randomly generated webhook ID, allow **POST**, and keep **Only accessible from the local network** enabled.
2. Choose **Edit in YAML** and paste automation 1 below. Replace `REPLACE_WITH_RANDOM_WEBHOOK_ID` with the generated ID. Edit the light and media player entity IDs, then save.
3. Enable webhooks in the TV companion and paste the full URL, for example `http://192.168.1.30:8123/api/webhook/REPLACE_WITH_RANDOM_WEBHOOK_ID`. Select **Adhan** and save. Leave the bearer token blank for a standard Home Assistant webhook. A proxy that requires authorization can use the optional token.
4. Run **Test Webhook** and check the automation traces. A successful test sends `event: test` and stops at the condition, so it leaves lights and media alone. Use **Run actions** in Home Assistant to check the actions separately. The TV's scheduled Adhan must actually play to produce `adhan-fired`. Previewing a sound is a different action.
5. Keep the URL private. Its ID grants permission to trigger the automation. Use HTTPS outside a trusted LAN. Blank credential fields preserve saved values. The companion hides the stored URL, password and bearer token on reads.

The TV sends one JSON POST per selected event with a five-second deadline. The timestamp is Unix time in milliseconds. For example, an Adhan request looks like this.

```json
{
  "source": "islamic-tv-os",
  "device": "islamic_tv",
  "event": "adhan",
  "timestamp": 1797210000000,
  "data": { "prayer": "fajr", "id": "fajr" }
}
```

| Event | Data available to a webhook automation |
| --- | --- |
| `adhan` | `trigger.json.data.prayer` and the recording ID in `trigger.json.data.id` |
| `nightDim` / `screenOff` | `trigger.json.data.active` is true on entry and false on exit. `displayMode` gives the new mode. |
| `prayerSoon` | `prayer` and `timeMs` for the upcoming prayer, normally within the last five minutes |
| `test` | Empty data object. The test bypasses event filters. |

Each webhook ID can belong to only one automation. To handle several events at this URL, use **Choose** actions in that automation, with a template checking `trigger.json.event` in each branch. Move the Adhan condition into its own branch when doing this.

## Three automations

Paste each block separately in the automation editor's YAML view. Replace the example entity IDs with yours.

### 1. Dim the lights and pause media at Adhan

```yaml
alias: Islamic TV - Adhan quiet time
triggers:
  - trigger: webhook
    webhook_id: REPLACE_WITH_RANDOM_WEBHOOK_ID
    allowed_methods:
      - POST
    local_only: true
conditions:
  - condition: template
    value_template: >-
      {{ trigger.json is defined and trigger.json.source == 'islamic-tv-os'
         and trigger.json.device == 'islamic_tv' and trigger.json.event == 'adhan' }}
actions:
  - action: light.turn_on
    target:
      entity_id: light.living_room
    data:
      brightness_pct: 20
      transition: 3
  - action: media_player.media_pause
    target:
      entity_id:
        - media_player.living_room_speaker
        - media_player.kitchen_speaker
mode: single
```

For MQTT-only use, replace the entire `triggers` and `conditions` sections above with this block. Keep the TV playing the Adhan out of the list of players to pause.

```yaml
triggers:
  - trigger: state
    entity_id: binary_sensor.islamic_tv_adhan_active
    from: "off"
    to: "on"
```

### 2. Activate a warm scene when Night Dim starts

Create a warm-light scene in **Settings → Automations & scenes → Scenes**. This automation uses the discovered MQTT binary sensor. Requiring the transition from off to on prevents a retained value from starting the scene when Home Assistant reconnects.

```yaml
alias: Islamic TV - Warm evening
triggers:
  - trigger: state
    entity_id: binary_sensor.islamic_tv_night_dim_active
    from: "off"
    to: "on"
actions:
  - action: scene.turn_on
    target:
      entity_id: scene.living_room_warm_evening
    data:
      transition: 4
mode: single
```

For a webhook **Choose** branch, the equivalent template is `{{ trigger.json.event == 'nightDim' and trigger.json.data.active }}`.

### 3. Stop audio and enable Night Dim at bedtime

This uses the MQTT command subscription. Keep either or both actions, and set your local bedtime. Use the same actions in an existing bedtime routine if you prefer.

```yaml
alias: Islamic TV - Bedtime
triggers:
  - trigger: time
    at: "22:30:00"
actions:
  - action: mqtt.publish
    data:
      topic: islamic_tv/cmd
      payload: stop_audio
      qos: 0
      retain: false
  - action: mqtt.publish
    data:
      topic: islamic_tv/cmd
      payload: night_dim_on
      qos: 0
      retain: false
mode: single
```

The six supported payloads are `night_dim_on`, `night_dim_off`, `screen_off`, `screen_on`, `stop_audio` and `test_adhan`. Send plain text with **retain off**. The TV ignores retained commands delivered when it subscribes. Commands sent while the TV is offline are not queued.

## Lovelace dashboard

The discovered Night Dim binary sensor reports status. For a working toggle, add this MQTT switch to Home Assistant's `configuration.yaml`. Merge it into any existing `mqtt` and `switch` sections so each key appears once. Check the configuration and reload MQTT entities or restart Home Assistant.

```yaml
mqtt:
  switch:
    - name: Islamic TV Night Dim
      unique_id: islamic_tv_night_dim_control
      command_topic: islamic_tv/cmd
      state_topic: islamic_tv/night_dim
      availability_topic: islamic_tv/availability
      payload_on: night_dim_on
      payload_off: night_dim_off
      state_on: "ON"
      state_off: "OFF"
      qos: 0
      retain: false
```

In the dashboard choose **Edit → Add card → Manual** and paste this card.

```yaml
type: entities
title: Islamic TV
show_header_toggle: false
entities:
  - entity: sensor.islamic_tv_next_prayer
    name: Next prayer
  - entity: binary_sensor.islamic_tv_adhan_active
    name: Adhan active
  - entity: switch.islamic_tv_night_dim
    name: Night Dim
```

## Troubleshooting

- **No entities** — In the MQTT integration, listen to `islamic_tv/#`, then run Test MQTT. Check the broker ACL and discovery prefix if state arrives without entities. If the TV is unavailable, check its LAN address, broker credentials, certificate and clock. Retry delays increase from 5 to 60 seconds.
- **Toggle does nothing** — Check that the TV is online, commands are enabled and Home Assistant may publish to the exact command topic. Confirm that `islamic_tv/night_dim` changes when you switch modes directly on the TV.
- **Webhook fails** — Check the scheme, IP, port and exact ID. The TV must be able to reach Home Assistant directly. Redirects are not followed. A 2xx response confirms HTTP acceptance. Inspect Home Assistant traces to verify that conditions matched.
