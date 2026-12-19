/**
 * Abhinandanam booking sync: forwards partner booking emails (MakeMyTrip, Goibibo, Booking.com, Agoda, …)
 * from the Gmail inbox that receives them to the booking system, which creates, changes or cancels the booking.
 *
 * Setup (once, ~5 minutes, free) — see BOOKING-SETUP.md "Partner sync":
 *   1. Sign in to the Gmail account that receives MakeMyTrip/Goibibo booking emails.
 *   2. Open https://script.google.com → New project → paste this file.
 *   3. Project Settings → Script properties → add:
 *        API_URL  = https://<your domain>/api/channels/email
 *        SECRET   = the same value as CHANNEL_INBOUND_SECRET on Cloudflare
 *   4. Run `syncPartnerEmails` once and allow access when Google asks.
 *   5. Triggers (clock icon) → Add trigger → syncPartnerEmails, time-driven, every 1 minute.
 *
 * Each sent email gets the Gmail label "abh-synced" so it is never sent twice (the server also ignores repeats).
 * Emails the server can't read go to "Needs review" in the admin panel; nothing is guessed.
 */

// Partner senders. Add more here if a partner emails from another domain.
var QUERY = 'from:(makemytrip.com OR go-mmt.com OR goibibo.com OR booking.com OR agoda.com OR expedia.com OR cleartrip.com OR airbnb.com) ' +
  'subject:(booking OR reservation OR cancel OR cancellation OR modified OR modification OR amended) newer_than:3d -label:abh-synced';

function syncPartnerEmails() {
  var props = PropertiesService.getScriptProperties();
  var url = props.getProperty('API_URL');
  var secret = props.getProperty('SECRET');
  if (!url || !secret) throw new Error('Set API_URL and SECRET in Project Settings → Script properties');

  var label = GmailApp.getUserLabelByName('abh-synced') || GmailApp.createLabel('abh-synced');
  var threads = GmailApp.search(QUERY, 0, 30);
  threads.forEach(function (thread) {
    var ok = true;
    thread.getMessages().forEach(function (m) {
      var res = UrlFetchApp.fetch(url, {
        method: 'post',
        contentType: 'application/json',
        headers: { Authorization: 'Bearer ' + secret },
        muteHttpExceptions: true,
        payload: JSON.stringify({
          message_id: m.getId(),
          received_at: m.getDate().toISOString(),
          from: m.getFrom(),
          subject: m.getSubject(),
          body: m.getPlainBody().slice(0, 20000),
        }),
      });
      var code = res.getResponseCode();
      if (code >= 300) {
        ok = false;
        console.error('Booking sync failed (' + code + '): ' + m.getSubject() + ' → ' + res.getContentText().slice(0, 300));
      }
    });
    if (ok) thread.addLabel(label); // failed ones are retried next minute
  });
}
