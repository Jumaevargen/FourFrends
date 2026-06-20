// ----- Footer year -----
document.getElementById("year").textContent = new Date().getFullYear();

// ----- Mobile nav toggle -----
const navToggle = document.getElementById("navToggle");
const nav = document.getElementById("nav");

navToggle.addEventListener("click", () => {
  const isOpen = nav.classList.toggle("is-open");
  navToggle.setAttribute("aria-expanded", String(isOpen));
});

nav.querySelectorAll("a").forEach((link) => {
  link.addEventListener("click", () => {
    nav.classList.remove("is-open");
    navToggle.setAttribute("aria-expanded", "false");
  });
});

// ----- Booking form submission -----
const form = document.getElementById("bookingForm");
const statusEl = document.getElementById("formStatus");
const submitBtn = document.getElementById("submitBtn");

form.addEventListener("submit", async (event) => {
  event.preventDefault();

  const formData = new FormData(form);
  const payload = Object.fromEntries(formData.entries());

  // Basic client-side checks (the server validates again — never trust the client alone).
  if (!payload.name || payload.name.trim().length < 2) {
    showStatus("Пожалуйста, укажите имя.", "error");
    return;
  }
  if (!payload.phone || payload.phone.replace(/\D/g, "").length < 7) {
    showStatus("Пожалуйста, укажите корректный номер телефона.", "error");
    return;
  }

  submitBtn.disabled = true;
  submitBtn.textContent = "Отправляем…";
  showStatus("", "");

  try {
    const response = await fetch("/api/booking", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });

    const data = await response.json();

    if (response.ok && data.ok) {
      showStatus("Спасибо! Заявка отправлена, мы скоро свяжемся с вами.", "success");
      form.reset();
    } else {
      showStatus(data.error || "Не удалось отправить заявку. Попробуйте ещё раз.", "error");
    }
  } catch (err) {
    showStatus("Проблема с подключением. Проверьте интернет и попробуйте снова.", "error");
  } finally {
    submitBtn.disabled = false;
    submitBtn.textContent = "Отправить заявку";
  }
});

function showStatus(message, type) {
  statusEl.textContent = message;
  statusEl.classList.remove("is-success", "is-error");
  if (type === "success") statusEl.classList.add("is-success");
  if (type === "error") statusEl.classList.add("is-error");
}
