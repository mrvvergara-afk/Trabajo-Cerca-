import json, secrets, os, sys

os.umask(0o077)
with open(sys.argv[1], "x") as f:
    json.dump(
        {
            k: secrets.token_urlsafe(40)
            for k in ["metrics", "A", "B", "C", "D", "CHATGPT", "GEMINI"]
        },
        f,
    )
