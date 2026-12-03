"""Telegram bot for one user: long-polled commands, queue cards with inline buttons, notifications.

Only messages from the configured chatId are accepted. Every send is skipped (and logged) in dry-run.
"""
import html
import logging
import threading
import time
from datetime import datetime

from .db import get_db, is_dry_run
from . import outreach
from . import queue as q
from . import settings as st
from .contacts import valid_email

log = logging.getLogger("automation")

API = "https://api.telegram.org/bot{token}/{method}"
POLL_TIMEOUT = 25
HELP_TEXT = (
    "<b>Job hunt automation</b>\n"
    "/status - settings, last run, today's emails\n"
    "/run - start a run now\n"
    "/pause - stop scheduled runs and auto-send\n"
    "/resume - start them again\n"
    "/queue - jobs waiting for you\n"
    "/today - emails sent today\n"
    "/help - this message\n\n"
    "Reply to a job card with an email address to set the recruiter email."
)


LABEL_WORDS = {"verified": "Verified", "likely": "Likely", "untested": "Not checked yet",
               "unverifiable": "Can't be verified", "invalid": "Invalid"}


def esc(value):
    return html.escape(str(value if value is not None else ""), quote=False)


def _fmt_time(value):
    if isinstance(value, datetime):
        from datetime import timezone
        return value.replace(tzinfo=timezone.utc).astimezone().strftime("%d %b %H:%M")
    return "-"


class TelegramApiError(Exception):
    def __init__(self, status, description=""):
        super().__init__(f"Telegram API {status}: {description}")
        self.status = status
        self.description = description


class TelegramBot:
    def __init__(self, user_id, token, chat_id, db=None, dry_run=None, http=None):
        self.user_id = st.to_oid(user_id)
        self.token = token
        self.chat_id = str(chat_id)
        self._db = db
        self.dry_run = is_dry_run() if dry_run is None else dry_run
        self.http = http
        self._prompts = {}  # prompt message_id -> queue item id ("Change email" prompts)
        self._conflict_logged = False

    @property
    def db(self):
        return self._db if self._db is not None else get_db()

    # --- API --------------------------------------------------------------------------------------

    def api(self, method, http_timeout=15, **params):
        if self.http is None:
            import requests
            self.http = requests.Session()
        resp = self.http.post(API.format(token=self.token, method=method), json=params, timeout=http_timeout)
        try:
            data = resp.json()
        except ValueError:
            data = {}
        if resp.status_code != 200 or not data.get("ok"):
            raise TelegramApiError(resp.status_code, data.get("description", ""))
        return data.get("result")

    def send(self, text, reply_markup=None, reply_to=None, force_reply=False):
        """Sends an HTML message to the configured chat. Returns the message_id (None in dry-run/on error)."""
        if self.dry_run:
            log.info("[dry-run] would send Telegram message: %s", text[:300].replace("\n", " | "))
            return None
        params = {"chat_id": self.chat_id, "text": text[:4000], "parse_mode": "HTML",
                  "disable_web_page_preview": True}
        if reply_markup:
            params["reply_markup"] = reply_markup
        elif force_reply:
            params["reply_markup"] = {"force_reply": True}
        if reply_to:
            params["reply_to_message_id"] = reply_to
        try:
            return (self.api("sendMessage", **params) or {}).get("message_id")
        except Exception as e:
            log.warning("Telegram send failed: %s", e)
            return None

    def answer_callback(self, callback_id, text=""):
        if self.dry_run:
            return
        try:
            self.api("answerCallbackQuery", callback_query_id=callback_id, text=text[:190])
        except Exception as e:
            log.debug("answerCallbackQuery failed: %s", e)

    def clear_buttons(self, message_id):
        if self.dry_run or not message_id:
            return
        try:
            self.api("editMessageReplyMarkup", chat_id=self.chat_id, message_id=message_id,
                     reply_markup={"inline_keyboard": []})
        except Exception as e:
            log.debug("editMessageReplyMarkup failed: %s", e)

    # --- cards ------------------------------------------------------------------------------------

    @staticmethod
    def card_text(item):
        lines = [f"<b>{esc(item.get('title'))}</b>", f"{esc(item.get('company'))}"
                 + (f" - {esc(item.get('location'))}" if item.get("location") else ""),
                 f"Score: <b>{esc(round(float(item.get('score') or 0)))}</b>"]
        if item.get("contactEmail"):
            name = esc(item.get("contactName")) if item.get("contactName") else ""
            if name and item.get("contactTitle"):
                name += f", {esc(item['contactTitle'])}"
            if name:
                lines.append(f"Recruiter: {name}")
            label = item.get("emailLabel") or ("verified" if item.get("emailVerified") else None)
            lines.append(f"Email: &lt;{esc(item['contactEmail'])}&gt; ({LABEL_WORDS.get(label, 'Not checked yet')})")
        elif item.get("status") == "pending_email" and item.get("finderTaskId") and not item.get("finderTaskDone"):
            lines.append("Searching for a recruiter… I will update this card when the search finishes. "
                         "You can also reply to this message with an email.")
        else:
            lines.append("No recruiter email found. Reply to this message with one.")
        why = item.get("contactReason") or item.get("reason")
        if why:
            lines.append(f"<i>{esc(why)}</i>")
        if item.get("contactReason") and item.get("reason") and item["reason"] != item["contactReason"]:
            lines.append(f"<i>{esc(item['reason'])}</i>")
        draft = item.get("draft") or {}
        if draft.get("subject"):
            lines.append(f"\nSubject: {esc(draft['subject'])}")
        if item.get("jobRef"):
            lines.append(f'<a href="{html.escape(str(item["jobRef"]), quote=True)}">Job posting</a>')
        return "\n".join(lines)

    @staticmethod
    def card_keyboard(item):
        iid = str(item["_id"])
        row = []
        if item.get("contactEmail"):
            row.append({"text": "Send", "callback_data": f"send:{iid}"})
        row.append({"text": "Skip", "callback_data": f"skip:{iid}"})
        row.append({"text": "Change email" if item.get("contactEmail") else "Add email",
                    "callback_data": f"email:{iid}"})
        return {"inline_keyboard": [row]}

    def send_card(self, item):
        mid = self.send(self.card_text(item), reply_markup=self.card_keyboard(item))
        if mid:
            self.db[st.QUEUE].update_one({"_id": item["_id"]}, {"$set": {"telegramMessageId": mid}})
        return mid

    # --- notifications (runner / worker) ----------------------------------------------------------

    @staticmethod
    def summary_lines(items, limit=10):
        """Short "what happened" lines for the run summary: auto-sent first, then waiting; at most `limit`."""
        auto = [i for i in (items or []) if i.get("outcome") in ("auto_sent", "would_auto_send")]
        waiting = [i for i in (items or []) if str(i.get("outcome") or "").startswith(("queued_", "would_queue"))]
        rows = [f"Sent: {esc(i.get('title'))} @ {esc(i.get('company'))} -> {esc(i.get('contactEmail'))}" for i in auto]
        rows += [f"Waiting: {esc(i.get('title'))} @ {esc(i.get('company'))} ({esc(round(float(i.get('score') or 0)))})"
                 + (f" - {esc(i['reason'])}" if i.get("reason") else "") for i in waiting]
        if len(rows) > limit:
            rows = rows[:limit - 1] + [f"... and {len(rows) - (limit - 1)} more (/queue shows what is waiting)"]
        return rows

    def run_summary(self, user_id, status, summary, items=None, report_url=None):
        text = (f"<b>Run finished</b> ({esc(status)})\nScraped {summary.get('scraped', 0)}, "
                f"qualified {summary.get('qualified', 0)}, auto-sent {summary.get('autoSent', 0)}, "
                f"waiting for you {summary.get('queued', 0)}")
        rows = self.summary_lines(items)
        if rows:
            text += "\n" + "\n".join(rows)
        errors = summary.get("errors") or []
        if errors:
            text += "\nErrors:\n" + "\n".join(f"- {esc(e)}" for e in errors[:5])
        markup = None
        if report_url and str(report_url).startswith("https://"):
            markup = {"inline_keyboard": [[{"text": "Open HTML Dashboard", "url": str(report_url)}]]}
        elif report_url:
            text += f"\nReport: <code>{esc(report_url)}</code>"
        self.send(text, reply_markup=markup)

    def send_process_report(self, headline, summary_text, report_url=None):
        text = f"<b>{esc(headline)}</b>\n{esc(summary_text)}"
        markup = None
        if report_url and str(report_url).startswith("https://"):
            markup = {"inline_keyboard": [[{"text": "Open HTML Dashboard", "url": str(report_url)}]]}
        elif report_url:
            text += f"\nReport: <code>{esc(report_url)}</code>"
        self.send(text, reply_markup=markup)

    def auth_required(self, user_id, providers, message):
        names = ", ".join(p.capitalize() for p in providers)
        self.send(f"<b>{esc(names)} is logged out.</b>\n{esc(message)}\n\n"
                  "Log in on the PC (in the scraper browser), then send /run.")

    def auto_sent(self, item):
        if item:
            self.send(f"Auto-sent: {esc(item.get('title'))} at {esc(item.get('company'))} "
                      f"to {esc(item.get('contactEmail'))}")

    def new_item(self, item):
        if item and item.get("status") in ("pending_email", "pending_approval", "failed"):
            self.send_card(item)

    # --- update handling --------------------------------------------------------------------------

    def _authorized(self, chat):
        return str((chat or {}).get("id")) == self.chat_id

    def handle_update(self, update):
        try:
            if "callback_query" in update:
                self._handle_callback(update["callback_query"])
            elif "message" in update:
                self._handle_message(update["message"])
        except Exception:
            log.exception("Telegram update %s failed", update.get("update_id"))

    def _own_item(self, item_id):
        item = q.get_item(item_id, self.db)
        return item if item and item.get("userId") == self.user_id else None

    def _handle_callback(self, cb):
        msg = cb.get("message") or {}
        if not self._authorized(msg.get("chat")):
            log.info("Ignoring Telegram callback from chat %s", (msg.get("chat") or {}).get("id"))
            return
        action, _, item_id = (cb.get("data") or "").partition(":")
        item = self._own_item(item_id) if item_id else None
        if not item:
            self.answer_callback(cb.get("id"), "This job is no longer in the queue.")
            return
        if action == "send":
            if not item.get("contactEmail"):
                self.answer_callback(cb.get("id"), "Add an email first.")
                return
            approved = q.set_status(item["_id"], "approved", self.db, reason="Approved on Telegram")
            if not approved:
                self.answer_callback(cb.get("id"), f"Already {item.get('status')}.")
                return
            self.answer_callback(cb.get("id"), "Sending...")
            self.clear_buttons(msg.get("message_id"))
            ok, message = outreach.send_queue_item(approved, self.db, auto=False)
            self.send(("Sent: " if ok else "Not sent: ") + esc(message), reply_to=msg.get("message_id"))
        elif action == "skip":
            q.set_status(item["_id"], "skipped", self.db, reason="Skipped on Telegram")
            self.answer_callback(cb.get("id"), "Skipped.")
            self.clear_buttons(msg.get("message_id"))
        elif action == "email":
            self.answer_callback(cb.get("id"), "Reply with the recruiter's email.")
            mid = self.send(f"Reply to this message with the recruiter email for "
                            f"<b>{esc(item.get('title'))}</b> at {esc(item.get('company'))}.", force_reply=True)
            if mid:
                self._prompts[mid] = item["_id"]
        else:
            self.answer_callback(cb.get("id"), "Unknown action.")

    def _item_for_reply(self, reply_to):
        mid = reply_to.get("message_id")
        if mid in self._prompts:
            return self._own_item(self._prompts[mid])
        return self.db[st.QUEUE].find_one({"userId": self.user_id, "telegramMessageId": mid})

    def _handle_message(self, msg):
        if not self._authorized(msg.get("chat")):
            log.info("Ignoring Telegram message from chat %s", (msg.get("chat") or {}).get("id"))
            return
        text = (msg.get("text") or "").strip()
        reply_to = msg.get("reply_to_message")
        if reply_to and not text.startswith("/"):
            self._handle_email_reply(reply_to, text)
            return
        command = text.split()[0].split("@")[0].lower() if text.startswith("/") else ""
        handler = {
            "/status": self.cmd_status, "/run": self.cmd_run, "/pause": self.cmd_pause, "/resume": self.cmd_resume,
            "/queue": self.cmd_queue, "/today": self.cmd_today, "/help": self.cmd_help, "/start": self.cmd_help,
        }.get(command)
        if handler:
            handler()
        elif text:
            self.send("Unknown command. Send /help.")

    def _handle_email_reply(self, reply_to, text):
        item = self._item_for_reply(reply_to)
        if not item:
            self.send("That message is not a job card. Reply to a card to set its email.")
            return
        email = text.strip().strip("<>").lower()
        if not valid_email(email):
            self.send(f"'{esc(text[:80])}' is not a valid email address. Reply again with one.")
            return
        if item.get("status") in ("sent", "skipped", "sending"):
            self.send(f"This job is already {esc(item['status'])}.")
            return
        updated = q.set_status(item["_id"], "pending_approval", self.db, contactEmail=email, emailVerified=False, emailLabel="untested", contactReason=None, finderTaskDone=True,
                               reason="Email supplied on Telegram (not verified)")
        if updated:
            self.clear_buttons(item.get("telegramMessageId"))
            self.send_card(updated)

    def _command(self, name):
        self.db["automation_commands"].insert_one({"userId": self.user_id, "command": name, "source": "telegram",
                                                   "createdAt": datetime.utcnow(), "consumedAt": None})

    def cmd_help(self):
        self.send(HELP_TEXT)

    def cmd_run(self):
        self._command("run")
        self.send("Run requested. The worker starts it within a few seconds.")

    def cmd_pause(self):
        st.save_settings(self.user_id, {"paused": True}, self.db)
        self._command("pause")
        self.send("Paused. No scheduled runs or auto-sends until /resume.")

    def cmd_resume(self):
        st.save_settings(self.user_id, {"paused": False}, self.db)
        self._command("resume")
        self.send("Resumed.")

    def cmd_status(self):
        s = st.load_settings(self.user_id, self.db)
        counts = q.status_counts(self.user_id, self.db)
        sent = st.sent_today_count(self.user_id, self.db)
        state = "paused" if s.get("paused") else ("on" if s.get("enabled") else "off")
        summary = s.get("lastRunSummary") or {}
        from . import runner  # imported here: runner is not needed to build a bot
        live = runner.active_run(self.user_id, self.db)
        live_line = ""
        if live:
            counts_now = live.get("summary") or {}
            live_line = (f"<b>Run in progress</b>: {esc(live.get('phase') or live.get('status'))}"
                         + (f" - {esc(live['phaseDetail'])}" if live.get("phaseDetail") else "")
                         + f" ({counts_now.get('autoSent', 0)} auto-sent, {counts_now.get('queued', 0)} waiting"
                         + (", dry run" if live.get("dryRun") else "") + ")\n")
        self.send(
            f"<b>Automation {state}</b>\n" + live_line +
            f"Last run: {_fmt_time(s.get('lastRunAt'))} ({esc(s.get('lastRunStatus') or '-')})"
            + (f", {summary.get('autoSent', 0)} auto-sent, {summary.get('queued', 0)} queued" if summary else "")
            + f"\nNext run: {_fmt_time(s.get('nextRunAt'))}\n"
            f"Active hours: {esc(s['activeHours'].get('start'))}-{esc(s['activeHours'].get('end'))}\n"
            f"Sent today: {sent}/{s['dailyEmailCap']}\n"
            f"Waiting: {counts['pending_approval']} to approve, {counts['pending_email']} need an email, "
            f"{counts['approved']} approved")

    def cmd_queue(self):
        items = q.list_items(self.user_id, ["pending_approval", "pending_email"], limit=10, db=self.db)
        if not items:
            self.send("Nothing is waiting for you.")
            return
        for item in items:
            self.send_card(item)

    def cmd_today(self):
        start = st.local_day_start_utc()
        items = list(self.db[st.QUEUE].find({"userId": self.user_id, "status": "sent", "sentAt": {"$gte": start}})
                     .sort("sentAt", 1))
        if not items:
            self.send("No emails sent today.")
            return
        lines = [f"<b>Sent today ({len(items)})</b>"]
        lines += [f"- {esc(i.get('title'))} at {esc(i.get('company'))} -> {esc(i.get('contactEmail'))}" for i in items]
        self.send("\n".join(lines))

    # --- polling ----------------------------------------------------------------------------------

    def poll_once(self):
        """One getUpdates call. Returns the number of updates handled."""
        s = self.db[st.SETTINGS].find_one({"userId": self.user_id}, {"telegramOffset": 1}) or {}
        offset = s.get("telegramOffset")
        params = {"timeout": POLL_TIMEOUT, "allowed_updates": ["message", "callback_query"]}
        if offset:
            params["offset"] = int(offset)
        updates = self.api("getUpdates", http_timeout=POLL_TIMEOUT + 10, **params) or []
        for upd in updates:
            self.handle_update(upd)
            st.save_settings(self.user_id, {"telegramOffset": int(upd["update_id"]) + 1}, self.db)
        return len(updates)

    def run_forever(self, stop_event):
        backoff = 5
        while not stop_event.is_set():
            try:
                self.poll_once()
                backoff = 5
                self._conflict_logged = False
            except TelegramApiError as e:
                if e.status == 409:
                    if not self._conflict_logged:
                        log.warning("Telegram getUpdates conflict for user %s (a webhook is set or another bot "
                                    "instance is polling): %s. Backing off.", self.user_id, e.description)
                        self._conflict_logged = True
                    wait = 120
                elif e.status in (401, 404):
                    log.error("Telegram bot token rejected for user %s; stopping polling.", self.user_id)
                    return
                else:
                    log.warning("Telegram API error for user %s: %s", self.user_id, e)
                    wait = backoff
                    backoff = min(backoff * 2, 300)
                stop_event.wait(wait)
            except Exception as e:
                log.warning("Telegram polling error for user %s: %s (retry in %ss)", self.user_id, e, backoff)
                stop_event.wait(backoff)
                backoff = min(backoff * 2, 300)


def start_polling_thread(bot, stop_event):
    t = threading.Thread(target=bot.run_forever, args=(stop_event,), name=f"telegram-{bot.user_id}", daemon=True)
    t.start()
    return t


def bot_for_user(user_id, db=None, dry_run=None):
    token, chat_id = outreach.telegram_config(user_id, db)
    if not token:
        return None
    return TelegramBot(user_id, token, chat_id, db=db, dry_run=dry_run)
