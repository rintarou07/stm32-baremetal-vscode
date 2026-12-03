# STM32 Bare-Metal Helper (VS Code Extension)

Extension VS Code gọn nhẹ, đa nền tảng (**Windows & Linux**) dành cho lập trình **STM32 Bare-Metal & CMSIS** (không HAL, không CubeMX bắt buộc) trên 2 dòng chip phổ biến:
- **Blue Pill `STM32F103C8`** (ARM Cortex-M3 — `64 KB Flash`, `20 KB RAM`, `STM32F103.svd`)
- **`STM32F407VET6`** (ARM Cortex-M4 + FPU — `512 KB Flash`, `128 KB RAM + 64 KB CCM`, tự bật FPU `CPACR` trong `startup.c`, `STM32F407.svd`)

## Tính năng chính
- **Tạo project trong 5 giây** (`Ctrl+Shift+P` → **`STM32: New Project (F103 / F407)`**):
  - Tự sinh đầy đủ `linker.ld`, `startup.c`, `main.c`, `Makefile` (chạy được trên cả Windows `cmd` lẫn Linux `bash`), `.clangd`, `.vscode/{tasks.json,launch.json,STM32*.svd}`.
  - Đóng gói sẵn header **CMSIS chính thức** ngay trong thư mục `cmsis/` của mỗi project — chỉ cần `#include "stm32f4xx.h"` hoặc `#include "stm32f1xx.h"` là gõ thanh ghi `RCC->AHB1ENR`, `GPIOA->MODER`, `TIM2->CCR2` với đầy đủ autocomplete từ `clangd`, **không cần cài thêm thư viện ngoài**.
- **4 nút thao tác nhanh** xuất hiện đồng thời ở **góc trên-phải Editor Title Bar** và **thanh Status Bar dưới-trái**:
  - `🔧 Build` (`make`)
  - `▶ Flash` (`make flash` qua OpenOCD + ST-Link; tự nhận cả project `Makefile` sinh từ STM32CubeMX)
  - `🐞 Debug` (mở `Cortex-Debug` + `XPERIPHERALS` soi bit thanh ghi theo `.svd`)
  - `🗑 Clean` (`make clean`)

---

## Phần 1 — Cài Toolchain trên máy (chỉ làm 1 lần)

Extension cần 3 công cụ dòng lệnh nằm trong biến môi trường `PATH`:
1. `arm-none-eabi-gcc` + `arm-none-eabi-gdb` (hoặc `gdb-multiarch` trên Ubuntu)
2. `make` (GNU Make)
3. `openocd`

### A. Trên Windows 10 / 11

#### Cách 1: Cài nhanh bằng Scoop (khuyên dùng — gọn sạch nhất)
Mở **PowerShell** (không cần Admin) và chạy lần lượt:
```powershell
# Nếu máy chưa có Scoop, cài Scoop trước:
Set-ExecutionPolicy -ExecutionPolicy RemoteSigned -Scope CurrentUser
Invoke-RestMethod -Uri https://get.scoop.sh | Invoke-Expression

# Cài đủ bộ ARM GCC + OpenOCD + GNU Make + Zadig:
scoop bucket add extras
scoop install gcc-arm-none-eabi openocd make zadig
```

#### Cách 2: Cài bằng Winget + file tải rời (nếu không dùng Scoop)
1. Cài **ARM GNU Toolchain** và **Make**:
   ```powershell
   winget install -e --id Arm.ArmGnuToolchain
   winget install -e --id ezwinports.make
   ```
   *(Hoặc tải bản cài đặt ARM GCC từ trang chính thức của Arm và nhớ tick **"Add path to environment variable"** ở bước cuối.)*
2. Tải **xPack OpenOCD** tại [xpack-dev-tools/open-ocd-xpack/releases](https://github.com/xpack-dev-tools/open-ocd-xpack/releases), giải nén vào `C:\tools\openocd` rồi thêm `C:\tools\openocd\bin` vào **System Environment Variables → `Path`**.

#### ⚠️ BẮT BUỘC trên Windows: Cài driver USB WinUSB cho ST-Link
OpenOCD trên Windows không dùng chung driver VCP/STSW mặc định nếu chưa có **WinUSB**. Để `▶ Flash` nhận mạch ST-Link V2:
1. Cắm mạch nạp **ST-Link** vào cổng USB.
2. Mở **Zadig** (vừa cài qua Scoop hoặc tải tại [zadig.akeo.ie](https://zadig.akeo.ie/)).
3. Vào menu **Options → List All Devices**.
4. Chọn đúng thiết bị **`STM32 STLink`** hoặc **`ST-LINK/V2`** trong danh sách (nếu hiện nhiều Interface, chọn interface Debug không phải Virtual COM / Mass Storage).
5. Chọn driver đích bên phải mũi tên là **`WinUSB`** → bấm **Replace Driver** (hoặc **Install Driver**).

Mở **PowerShell mới** kiểm tra lại cả 3 lệnh đều phải chạy được:
```powershell
arm-none-eabi-gcc --version
make --version
openocd --version
```

---

### B. Trên Linux

#### 1. Arch Linux / Manjaro / EndeavourOS
```bash
sudo pacman -S --needed arm-none-eabi-gcc arm-none-eabi-newlib arm-none-eabi-gdb make openocd
```
*(Thường `/usr/lib/udev/rules.d/60-openocd.rules` đi kèm `openocd` đã tự nhận ST-Link không cần `sudo`; nếu báo lỗi quyền USB, chạy `sudo udevadm control --reload-rules && sudo udevadm trigger` rồi rút cắm lại ST-Link.)*

#### 2. Ubuntu / Debian / Linux Mint / Pop!_OS
```bash
sudo apt update
sudo apt install -y gcc-arm-none-eabi gdb-multiarch openocd make
```
Cấp quyền USB cho ST-Link để không phải dùng `sudo`:
```bash
sudo tee /etc/udev/rules.d/99-stlink.rules > /dev/null <<'EOF'
ATTRS{idVendor}=="0483", ATTRS{idProduct}=="3744", TAG+="uaccess"
ATTRS{idVendor}=="0483", ATTRS{idProduct}=="3748", TAG+="uaccess"
ATTRS{idVendor}=="0483", ATTRS{idProduct}=="374b", TAG+="uaccess"
ATTRS{idVendor}=="0483", ATTRS{idProduct}=="374d", TAG+="uaccess"
ATTRS{idVendor}=="0483", ATTRS{idProduct}=="374e", TAG+="uaccess"
ATTRS{idVendor}=="0483", ATTRS{idProduct}=="374f", TAG+="uaccess"
ATTRS{idVendor}=="0483", ATTRS{idProduct}=="3752", TAG+="uaccess"
EOF
sudo udevadm control --reload-rules
sudo udevadm trigger
```
> **Lưu ý riêng cho Ubuntu/Debian khi bấm `Debug`:** Nếu máy bạn chỉ có `gdb-multiarch` (không có lệnh `arm-none-eabi-gdb`), hãy thêm 1 dòng vào VS Code User Settings (`Ctrl+,` → Open Settings JSON):
> ```json
> "cortex-debug.gdbPath": "gdb-multiarch"
> ```

---

## Phần 2 — Cài Extension vào VS Code

### 1. Cài các extension bổ trợ (bắt buộc cho Debug & Autocomplete)
Mở Terminal (hoặc tìm tên trong tab Extensions của VS Code) và chạy:
```bash
code --install-extension marus25.cortex-debug
code --install-extension llvm-vs-code-extensions.vscode-clangd
```
*(Khuyên cài thêm để xem `linker.ld` và `build/*.map` đẹp hơn:)*
```bash
code --install-extension zixuanwang.linkerscript
code --install-extension trond-snekvik.gnu-mapfiles
```

### 2. Cài Extension **`STM32 Bare-Metal Helper`**
Tải file [`dist/stm32-baremetal-0.3.0.vsix`](dist/stm32-baremetal-0.3.0.vsix) (hoặc tải ở mục **Releases** trên GitHub), rồi cài theo 1 trong 2 cách:
- **Bằng giao diện VS Code:** Mở tab **Extensions** (`Ctrl+Shift+X`) → bấm dấu **`...`** ở góc trên-phải panel Extensions → **Install from VSIX...** → chọn file `.vsix`.
- **Bằng dòng lệnh:**
  ```bash
  code --install-extension dist/stm32-baremetal-0.3.0.vsix
  ```
Sau khi cài xong, bấm `Ctrl+Shift+P` → `Developer: Reload Window` (nếu VS Code yêu cầu).

---

## Phần 3 — Hướng dẫn sử dụng

### 1. Tạo một project mới
1. Bấm **`Ctrl+Shift+P`** → gõ **`STM32: New Project (F103 / F407)`** → Enter.
2. Chọn chip:
   - `f103`: Blue Pill (`STM32F103C8`, Cortex-M3)
   - `f407`: `STM32F407VET6` (Cortex-M4F + FPU)
3. Chọn thư mục cha (hoặc bấm **Browse...**) và đặt tên thư mục project (không dấu cách).
4. Chọn **Open in Current Window** hoặc **Open in New Window**.

### 2. Viết code thanh ghi thuần hoặc CMSIS trong `main.c`
Project sinh ra đã cấu hình sẵn cả 2 kiểu:
- **Kiểu CMSIS (đã include sẵn trong `main.c`):**
  - F407 (`#include "stm32f4xx.h"`):
    ```c
    RCC->AHB1ENR |= RCC_AHB1ENR_GPIOAEN;
    GPIOA->MODER &= ~GPIO_MODER_MODER1_Msk;
    GPIOA->MODER |=  GPIO_MODER_MODER1_0;
    GPIOA->BSRR   =  GPIO_BSRR_BR1;
    ```
  - F103 (`#include "stm32f1xx.h"`):
    ```c
    RCC->APB2ENR |= RCC_APB2ENR_IOPCEN;
    GPIOC->CRH   &= ~(GPIO_CRH_MODE13_Msk | GPIO_CRH_CNF13_Msk);
    GPIOC->CRH   |=  GPIO_CRH_MODE13_1;
    GPIOC->BSRR   =  GPIO_BSRR_BR13;
    ```
- **Kiểu tự `#define` địa chỉ tuyệt đối:** Vẫn hoạt động bình thường y như giáo trình bare-metal.

### 3. Build, Flash, Debug, Clean
Mở file `main.c` bên trong project STM32:
- **Build (`🔧`):** Biên dịch tạo `build/firmware.elf`, `build/firmware.bin`, `build/firmware.map`.
- **Flash (`▶`):** Chạy OpenOCD nạp thẳng qua ST-Link và reset chạy ngay.
- **Debug (`🐞` / `F5`):** Dừng ở đầu `main()`. Mở sidebar **Run and Debug → `XPERIPHERALS`** để xem và chỉnh từng bit thanh ghi `RCC`, `GPIOA..E`, `TIM1..8` trực tiếp trên chip thật.
- **Clean (`🗑`):** Xóa thư mục `build/`.

### 4. Tùy chọn: Nối chân nạp ST-Link v2
| ST-Link V2 | STM32 (F103 & F407) | Ghi chú |
|---|---|---|
| `SWDIO` | `PA13` (`SWDIO`) | Bắt buộc — không cấu hình đè chân `PA13` |
| `SWCLK` | `PA14` (`SWCLK`) | Bắt buộc — không cấu hình đè chân `PA14` |
| `GND` | `GND` | Chung mass |
| `3.3V` | `3V3` | Chỉ nối nếu board chưa cấp nguồn riêng |
| `RST` *(tùy chọn)* | `NRST` | Nên nối để OpenOCD reset phần cứng ổn định |

---

## Phần 4 — Xử lý lỗi thường gặp

1. **Blue Pill dùng chip clone (CKS32 / CS32...) bị OpenOCD báo lỗi `UNEXPECTED idcode / CPUTAPID`:**
   - Mở `Makefile` trong project `f103`, bỏ comment dòng gợi ý `OPENOCD_EXTRA` hoặc chạy trong terminal:
     ```bash
     make flash OPENOCD_EXTRA='-c "set CPUTAPID 0"'
     ```
   - Với `Debug`, thêm `"-c", "set CPUTAPID 0"` vào giữa `interface/stlink.cfg` và `target/stm32f1x.cfg` trong `.vscode/launch.json`.
2. **Nạp xong báo `Verified OK` nhưng mạch không chạy:**
   - Kiểm tra jumper **`BOOT0`** trên mạch phải gạt về **`0` (`GND`)**, sau đó bấm nút **`RESET`** vật lý trên mạch.
3. **VS Code hiện gạch đỏ `#include "stm32f4xx.h"` dù `Build` vẫn chạy:**
   - Đảm bảo bạn đã cài `llvm-vs-code-extensions.vscode-clangd` (và **gỡ/tắt** Microsoft `C/C++` `ms-vscode.cpptools` nếu xung đột), sau đó bấm `Ctrl+Shift+P` → **`clangd: Restart language server`**.
4. **Windows báo `'make' is not recognized` hoặc `'openocd' is not recognized`:**
   - Chạy `where make` và `where openocd` trong PowerShell; kiểm tra đã mở lại VS Code sau khi thêm `PATH` chưa.

---

## Tự đóng gói lại `.vsix` từ mã nguồn (dành cho contributor)
Không cần cài `npm` hay `vsce`, chỉ cần Python 3:
```bash
python scripts/build_vsix.py
```
File installer mới sẽ được xuất ra tại `dist/stm32-baremetal-<version>.vsix`.
