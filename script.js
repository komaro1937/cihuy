// =========================================================================
// 1. DECODE URL BACKEND (ANTI-SCRAPER)
// =========================================================================
const _sysToken = "aHR0cHM6Ly9zY3JpcHQuZ29vZ2xlLmNvbS9tYWNyb3Mvcy9BS2Z5Y2J5TGs5ZkJzdm9MYlM3OTZ2T3E3RTg1YmdDWWVaQzVpYzd4ZUtSLTU0VVBlZ3lRNTM4SE5kbkFJUDdHOG9NaFV0SFB0Zy9leGVj";
const _endpointX = atob(_sysToken);

// =========================================================================
// 2. MENANGKAP ELEMEN HTML & KONSTANTA
// =========================================================================
const form = document.forms['submit-to-google-sheet'];
const elemenTotalUang = document.getElementById('total-uang');
const progressBar = document.getElementById('progress-bar');
const progressText = document.getElementById('progress-text');
const inputfile = document.getElementById('file-bukti');

// Target Kelas (sesuaikan jika target per anak berubah)
const targetBiaya = 15200000;
const MAX_BASE64_LENGTH = 2800000; // Batas ~2MB sesuai backend GAS

// =========================================================================
// 3. VALIDASI, KOMPRESI & KONVERSI FOTO KE BASE64
// =========================================================================
let sedangProsesFoto = false;

if (inputfile) {
  inputfile.addEventListener('change', function(e) {
    const file = e.target.files[0];
    const inputNamaFile = document.getElementById('file-name');
    const inputBase64 = document.getElementById('file-base64');

    if (inputNamaFile) inputNamaFile.value = '';
    if (inputBase64) inputBase64.value = '';

    if (!file) return;

    const tipeDiizinkan = ['image/jpeg', 'image/png', 'image/jpg'];
    const ekstensiValid = /\.(jpe?g|png)$/i.test(file.name);
    if (!tipeDiizinkan.includes(file.type) && !ekstensiValid) {
      showCustomAlert("Format Salah ⚠️", "Bukti transfer harus berupa gambar JPG atau PNG.");
      inputfile.value = '';
      return;
    }

    sedangProsesFoto = true;
    if (inputNamaFile) inputNamaFile.value = file.name;

    const reader = new FileReader();
    reader.onload = function(event) {
      const img = new Image();
      img.onload = function() {
        const maxUkuran = 1280;
        let width = img.width;
        let height = img.height;

        if (width > maxUkuran || height > maxUkuran) {
          if (width > height) {
            height = Math.round((height * maxUkuran) / width);
            width = maxUkuran;
          } else {
            width = Math.round((width * maxUkuran) / height);
            height = maxUkuran;
          }
        }

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);

        let hasilBase64 = canvas.toDataURL('image/jpeg', 0.8);
        if (hasilBase64.length > MAX_BASE64_LENGTH) {
          hasilBase64 = canvas.toDataURL('image/jpeg', 0.6);
        }

        if (hasilBase64.length > MAX_BASE64_LENGTH) {
          showCustomAlert("Ukuran Terlalu Besar ⚠️", "Foto bukti terlalu besar meski sudah dikompres. Coba pakai screenshot atau gambar lain maks. 2MB.");
          inputfile.value = '';
          if (inputNamaFile) inputNamaFile.value = '';
        } else if (inputBase64) {
          inputBase64.value = hasilBase64;
        }
        sedangProsesFoto = false;
      };

      img.onerror = function() {
        if (event.target.result.length > MAX_BASE64_LENGTH) {
          showCustomAlert("Ukuran Terlalu Besar ⚠️", "Ukuran gambar melebihi 2MB. Gunakan gambar yang lebih kecil ya.");
          inputfile.value = '';
          if (inputNamaFile) inputNamaFile.value = '';
        } else if (inputBase64) {
          inputBase64.value = event.target.result;
        }
        sedangProsesFoto = false;
      };

      img.src = event.target.result;
    };

    reader.onerror = function() {
      sedangProsesFoto = false;
      inputfile.value = '';
      if (inputNamaFile) inputNamaFile.value = '';
      showCustomAlert("Gagal Baca File", "Coba pilih ulang foto bukti transfernya ya.");
    };

    reader.readAsDataURL(file);
  });
}

// Helper parsing respon agar aman jika GAS mengembalikan HTML error
function parseJsonResponse(res) {
  return res.text().then(text => {
    try {
      return JSON.parse(text);
    } catch {
      throw new Error("Respon server bukan JSON (cek versi deployment GAS).");
    }
  });
}

// =========================================================================
// 4. FUNGSI UNTUK MENGAMBIL TOTAL KAS KELAS SAJA (GET)
// =========================================================================
function loadData() {
  if (!elemenTotalUang || !progressBar || !progressText) return;

  elemenTotalUang.innerText = 'Menghitung...';
  progressBar.style.width = '0%';
  progressText.innerText = '0';

  fetch(_endpointX, { redirect: 'follow' })
    .then(parseJsonResponse)
    .then(data => {
      const totalKeseluruhan = parseFloat(data.totalTerkumpul) || 0;

      elemenTotalUang.innerText = new Intl.NumberFormat('id-ID', {
        style: 'currency',
        currency: 'IDR'
      }).format(totalKeseluruhan);

      let persentase = (totalKeseluruhan / targetBiaya) * 100;
      if (persentase > 100) persentase = 100;
      progressBar.style.width = persentase + '%';
      progressText.innerText = persentase.toFixed(1);
    })
    .catch(error => {
      console.error('Error memuat total kas:', error.message);
      elemenTotalUang.innerText = 'Gagal memuat data';
    });
}

// =========================================================================
// 5. FUNGSI MENGIRIM SETORAN MAHASISWA KE BACKEND (POST)
// =========================================================================
if (form) {
  form.addEventListener('submit', e => {
    e.preventDefault();

    if (sedangProsesFoto) {
      showToast("Tunggu sebentar, foto sedang diproses...");
      return;
    }

    const inputBase64 = document.getElementById('file-base64');
    const inputNamaFile = document.getElementById('file-name');
    if (!inputBase64 || !inputBase64.value) {
      showCustomAlert("Bukti Belum Siap ⚠️", "Pilih foto bukti transfer (JPG/PNG) terlebih dahulu ya.");
      return;
    }

    // Pakai URLSearchParams & lewati file mentah agar ukuran tidak dobel
    const rawData = new FormData(form);
    const requestBody = new URLSearchParams();
    for (const [key, value] of rawData.entries()) {
      if (value instanceof File) continue;
      requestBody.append(key, value);
    }

    const submitButton = form.querySelector('button[type="submit"]');
    const teksAwal = submitButton ? submitButton.innerText : "Kirim Konfirmasi Setoran";
    if (submitButton) {
      submitButton.innerText = "Mengirim Bukti & Data...";
      submitButton.disabled = true;
    }

    fetch(_endpointX, {
      method: 'POST',
      body: requestBody,
      redirect: 'follow'
    })
      .then(parseJsonResponse)
      .then(data => {
        if (data.result === 'success') {
          showCustomAlert(
            "Konfirmasi Berhasil Dikirim! 🎉",
            "Bukti transfer kamu sudah masuk ke sistem bendahara. Mohon tunggu verifikasi selanjutnya ya!"
          );
          showToast("Data & Bukti terkirim!");
          form.reset();
          inputBase64.value = '';
          if (inputNamaFile) inputNamaFile.value = '';
          loadData();
        } else {
          showCustomAlert("Gagal Dikirim ⚠️", data.message);
        }
      })
      .catch(error => {
        console.error('Error saat submit:', error.message);
        showCustomAlert("Waduh, Gagal Kirim! 😢", "Detail: " + error.message);
      })
      .finally(() => {
        if (submitButton) {
          submitButton.innerText = teksAwal;
          submitButton.disabled = false;
        }
      });
  });
}

// =========================================================================
// 6. FITUR SLIDESHOW & ANIMASI SCROLL (UI/UX)
// =========================================================================
let slideIndex = 1;

function setupSlideshow() {
  const slides = document.getElementsByClassName("slide");
  const dotContainer = document.querySelector(".dot-container");

  if (dotContainer && slides.length > 0) {
    dotContainer.innerHTML = "";
    for (let i = 0; i < slides.length; i++) {
      const dot = document.createElement("span");
      dot.className = "dot";
      dot.setAttribute("onclick", `currentSlide(${i + 1})`);
      dotContainer.appendChild(dot);
    }
  }
  showSlides(slideIndex);
}

function plusSlides(n) { showSlides(slideIndex += n); }
function currentSlide(n) { showSlides(slideIndex = n); }

function showSlides(n) {
  const slides = document.getElementsByClassName("slide");
  const dots = document.getElementsByClassName("dot");

  if (slides.length === 0) return;

  if (n > slides.length) slideIndex = 1;
  if (n < 1) slideIndex = slides.length;

  for (let i = 0; i < slides.length; i++) {
    slides[i].style.display = "none";
  }
  for (let i = 0; i < dots.length; i++) {
    dots[i].className = dots[i].className.replace(" active", "");
  }

  slides[slideIndex - 1].style.display = "block";
  if (dots[slideIndex - 1]) dots[slideIndex - 1].className += " active";
}

// Jalankan inisialisasi saat DOM siap
document.addEventListener("DOMContentLoaded", () => {
  loadData();
  setupSlideshow();

  const observer = new IntersectionObserver((entries, obs) => {
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        entry.target.classList.add('tampil');
        obs.unobserve(entry.target);
      }
    });
  }, { threshold: 0.15 });

  document.querySelectorAll('.scroll-anim').forEach(el => observer.observe(el));
});

// =========================================================================
// 7. SISTEM CUSTOM MODAL, TOAST & SALIN NOMOR REKENING
// =========================================================================
function showToast(pesan) {
  const existingToast = document.getElementById('custom-toast');
  if (existingToast) existingToast.remove();
  const toast = document.createElement('div');
  toast.id = 'custom-toast';
  toast.innerHTML = `<span class="iconify" data-icon="mdi:check-decagram" style="font-size: 1.3rem;"></span> ${pesan}`;
  document.body.appendChild(toast);
  setTimeout(() => toast.classList.add('show'), 100);
  setTimeout(() => {
    toast.classList.remove('show');
    setTimeout(() => toast.remove(), 400);
  }, 3500);
}

function showCustomAlert(judul, pesan, callback) {
  const overlay = document.createElement('div');
  overlay.className = 'custom-modal-overlay';
  overlay.innerHTML = `
    <div class="custom-modal-box">
      <h3>${judul}</h3>
      <p>${pesan}</p>
      <div class="custom-modal-actions">
        <button class="modal-btn modal-btn-primary" id="modal-ok-btn">Mantap, Paham!</button>
      </div>
    </div>
  `;
  document.body.appendChild(overlay);
  document.getElementById('modal-ok-btn').onclick = () => {
    overlay.remove();
    if (callback) callback();
  };
}

// Fitur Salin Nomor Rekening Dinamis (dengan fallback browser HP lama)
function salinNoRek(idElemen) {
  const noRekElem = document.getElementById(idElemen);
  if (!noRekElem) {
    showToast("Gagal menyalin, silakan salin manual ya.");
    return;
  }

  const noRek = noRekElem.innerText.trim();

  if (navigator.clipboard && window.isSecureContext) {
    navigator.clipboard.writeText(noRek)
      .then(() => showToast("Nomor rekening berhasil disalin! 📋"))
      .catch(() => salinManualFallback(noRek));
  } else {
    salinManualFallback(noRek);
  }
}

function salinManualFallback(teks) {
  const textarea = document.createElement('textarea');
  textarea.value = teks;
  textarea.style.position = 'fixed';
  textarea.style.opacity = '0';
  document.body.appendChild(textarea);
  textarea.select();
  try {
    document.execCommand('copy');
    showToast("Nomor rekening berhasil disalin! 📋");
  } catch {
    showToast("Gagal menyalin, silakan salin manual ya.");
  }
  textarea.remove();
}
