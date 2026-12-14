// /api/account/channels (docs/decisions/web.md › The app's copy): the channel list and guide each playlist's app shares,
// for the website's Channels and guide page, used where the provider doesn't let web pages read it.
//   PUT            a signed-in device: a playlist's list (gzipped JSON from core ChannelShare), replacing its last one.
//                  Always on (Melvin, 2026-11-20): every signed-in app keeps its list here, not only for the website.
//   GET ?playlist  a signed-in device, always (it fills Live TV from the copy when the provider can't be reached), or
//                  the person's own signed-in browser from our own page (always on for Channels and guide admin)
// Only the list reaches Tuned. A channel opens in VLC on the person's device, which connects to the provider itself.
import { json } from "../../lib/auth.mjs";
import { KEEP_PLAYLISTS, readUpload } from "../../lib/channel-lists.mjs";
import { channelList, saveChannelList } from "../../lib/account-store.mjs";
import { gzippedListResponse, handleListRead, handleListUpload } from "../../lib/shared-lists.mjs";

export const PUT = (request) =>
    handleListUpload(request, {
        ratePrefix: "rl:channels",
        readUpload,
        save: (device, read, body) =>
            saveChannelList(
                device.account,
                read.playlist,
                body.toString("base64"),
                body.length,
                read.channels,
                device.name,
                KEEP_PLAYLISTS,
            ),
        response: (read) => ({ status: "ok", channels: read.channels }),
    });

export const GET = (request) =>
    handleListRead(request, {
        ratePrefix: "rl:channels-read",
        load: async (account, id) => {
            const found = await channelList(account, id);
            if (!found) return json({ status: "none" }, 404);
            return gzippedListResponse(found);
        },
    });
