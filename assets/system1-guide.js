(() => {
  const dialog = document.getElementById("system1-guide-dialog");
  const open = document.getElementById("open-system1-guide");
  const tutorial = {
  "title": "充值系统1提交教程",
  "slides": [
    {
      "src": "assets/system1-tutorial-01.png",
      "caption": "放入卡密并点击立即验证",
      "alt": "充值系统1教程第1步"
    },
    {
      "src": "assets/system1-tutorial-02.png",
      "caption": "获取密钥后粘贴 Session，并点击核对账户",
      "alt": "充值系统1教程第2步"
    },
    {
      "src": "assets/system1-tutorial-03.png",
      "caption": "确认邮箱无误后点击确认充值",
      "alt": "充值系统1教程第3步"
    },
    {
      "src": "assets/system1-tutorial-04.png",
      "caption": "任务提交后等待几十秒再查询状态",
      "alt": "充值系统1教程第4步"
    },
    {
      "src": "assets/system1-tutorial-05.png",
      "caption": "显示充值成功即为完成",
      "alt": "充值系统1教程第5步"
    }
  ]
};
  const image = dialog.querySelector("[data-tutorial-image]");
  const caption = dialog.querySelector("[data-tutorial-caption]");
  const current = dialog.querySelector("[data-tutorial-current]");
  const dots = [...dialog.querySelectorAll("[data-tutorial-dot]")];
  let active = 0;

  dialog.querySelector("[data-tutorial-title]").textContent = tutorial.title;
  dialog.querySelector("[data-tutorial-total]").textContent = String(tutorial.slides.length);

  function showStep(index) {
    active = (index + tutorial.slides.length) % tutorial.slides.length;
    const slide = tutorial.slides[active];
    image.src = slide.src;
    image.alt = slide.alt;
    caption.textContent = slide.caption;
    current.textContent = String(active + 1);
    dots.forEach((dot, position) => {
      dot.classList.toggle("is-active", position === active);
    });
  }

  open.addEventListener("click", () => {
    showStep(0);
    dialog.showModal();
    dialog.scrollTop = 0;
  });
  dialog.querySelector("[data-tutorial-prev]").addEventListener("click", () => showStep(active - 1));
  dialog.querySelector("[data-tutorial-next]").addEventListener("click", () => showStep(active + 1));

  dialog.addEventListener("keydown", (event) => {
    if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      event.preventDefault();
      showStep(active + (event.key === "ArrowLeft" ? -1 : 1));
    }
  });

  dialog.addEventListener("click", (event) => {
    if (event.target !== dialog) {
      return;
    }
    const bounds = dialog.getBoundingClientRect();
    if (event.clientX < bounds.left || event.clientX > bounds.right ||
        event.clientY < bounds.top || event.clientY > bounds.bottom) {
      dialog.close();
    }
  });
})();
