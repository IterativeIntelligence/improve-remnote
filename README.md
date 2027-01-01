# Improve

Sends your flashcard reviews to [Improve](https://letsimprove.com), so your coach there knows how your practice is going.

## Connect it

1. In Improve, ask your coach to connect RemNote. It gives you a link.
2. In RemNote, open this plugin's settings and paste the link under **Your Improve link**. Each knowledge base has a link of its own, so if yours isn't the only one in your RemNote account, open yours first.

Your past reviews are sent the first time. After that, reviews are sent when RemNote opens and a few seconds after you stop practicing. To send them yourself, run the command **Send reviews to Improve**.

## Data privacy

This plugin sends data to a third party: Improve, at the link you paste. It sends only over HTTPS to `https://letsimprove.com` or `https://staging.letsimprove.com` (where we try changes first), refuses a link to anywhere else, and never follows a redirect. For each review it sends

- when you answered the card,
- the text of the card's front, or of its answer when the front is a picture, or the picture's address when neither has any text,
- how it went: forgot, hard, good or easy,
- how many seconds you took.

It sends nothing else from the knowledge base you pasted the link in, nothing from any other, nothing anywhere else, and nothing at all until you paste a link. Anyone who has the link can add reviews to your Improve account, but can't read anything from it, so keep it to yourself.

To stop, remove the plugin or clear the link. To delete the reviews Improve holds, ask your coach there.
