import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
plt.style.use("dark_background")
fig, axes = plt.subplots(2, 1, figsize=(6, 8), gridspec_kw={"height_ratios": [1, 1.4]})
ax = axes[0]
ax.plot(["5 ott", "26 ott"], [56.6, 58.5], marker="o", color="#4C9AFF", lw=2.5)
for x, y in zip(["5 ott", "26 ott"], [56.6, 58.5]):
    ax.annotate(f"{y:.1f} kg".replace(".", ","), (x, y), textcoords="offset points", xytext=(0, 10), ha="center")
ax.set_ylim(54, 61); ax.set_title("Massimale chest press (1RM)"); ax.grid(alpha=0.2)
ax = axes[1]
ex = [("Lat machine (26/10)", 40, "40 kg x 6"), ("Rematore (27/10)", 40, "40 kg x 5"),
      ("Shoulder press (27/10)", 25, "25 kg x 10"), ("Incline chest press (26/10)", 20, "20 kg/lato x 8"),
      ("Curl bicipiti (27/10)", 12.5, "12,5 kg x 5"), ("Push down (27/10)", 5, "5 kg/braccio x 10")]
ex = ex[::-1]
bars = ax.barh([e[0] for e in ex], [e[1] for e in ex], color="#4C9AFF")
for b, e in zip(bars, ex):
    ax.text(b.get_width() + 0.8, b.get_y() + b.get_height()/2, e[2], va="center", fontsize=9)
ax.set_xlim(0, 58); ax.set_title("Serie più pesante per esercizio"); ax.grid(axis="x", alpha=0.2)
plt.tight_layout(); plt.savefig("/workspace/palestra/progressi.png", dpi=150)
