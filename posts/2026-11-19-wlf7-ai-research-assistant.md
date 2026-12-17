**Update, December 2026:** Soichiro Yasukawa, Chief of UNESCO's Disaster Risk Reduction Unit, launched the assistant at the Forum on 23 November, I presented it on 24 November, and it is now open to everyone. [Try the ICL Research Assistant](https://unescodrr.github.io/iclarticles/) (open the chat from the series webpage), or see the [slides (PDF)](assets/talks/wlf7-2026-yadav-a676.pdf). Photos and notes from the Forum are in [After months of remote work, meeting the team](blog/wlf7-meeting-the-team.html).

<figure class="post-clip"><video controls preload="none" playsinline poster="assets/video/wlf7-icl-launch-poster.jpg" width="720" height="1280"><source src="assets/video/wlf7-icl-launch.mp4" type="video/mp4"></video><figcaption>The launch at the Forum, 23 November 2026. <a href="https://www.youtube.com/watch?v=nhVnfwhDbT4">Full livestream of the day on YouTube</a>.</figcaption></figure>

Next week I travel to Faridabad for the 7th World Landslide Forum, hosted by Amrita Vishwa Vidyapeetham from 22 to 27 November. On 24 November, in Session 1.1, I present something I have been building since March: an AI research assistant for landslide science, made with UNESCO's Disaster Risk Reduction Unit and the International Consortium on Landslides (ICL).

## The problem it tries to solve

The landslide community has produced a large, valuable body of peer-reviewed work. But the people who most need it, such as engineers, planners and disaster managers, rarely have time to search journals, and much of it is not in their language. Good evidence exists. It just does not reach the decision.

## What I built

The assistant now indexes **223 articles** from Volumes 1 to 5 of *Progress in Landslide Research and Technology*, ICL's open-access book series, split into **1,130 passages** (overviews, abstracts, conclusions, and category and issue summaries) that are searched by meaning and by keyword (202 articles and 1,007 passages at the launch). When someone asks a question, it finds the most relevant passages, writes an answer from them, and links every statement back to its source so it can be checked. It answers in **12 languages**.

Under the hood it is retrieval-augmented generation: vector embeddings for search, a language model for the answer, and a serverless deployment on Cloudflare Workers so that it stays fast and cheap to run. Each question is translated for search, 20 candidate passages are reranked to the best 6, and the model checks whether that evidence is enough; if not, it reads the full open-access chapter before answering, citing every statement.

## What I learned building it

- **Citations are the product.** Practitioners do not need a confident paragraph; they need to see where it came from.
- **Retrieval quality matters more than the model.** Most of my time went into how papers are split into passages and how passages are ranked.
- **Language is a real barrier.** Answering in the user's language changed who could use the tool.

## What comes next

The assistant went live at the Forum, after passing all 120 questions of a test set in 12 languages. A [user guide](https://unescodrr.github.io/iclarticles/guide/) explains how to use it. Next come Volume 5 and future issues through an automated pipeline, deeper answers from full texts, and an extension to the journal *Landslides*, the Forum proceedings and IPL documents, together with a user evaluation in the ICL community.

*Co-authors: Soichiro Yasukawa (UNESCO), Shinji Sassa (National Institute of Maritime, Port and Aviation Technology, and ICL) and Matjaž Mikoš (University of Ljubljana).*
