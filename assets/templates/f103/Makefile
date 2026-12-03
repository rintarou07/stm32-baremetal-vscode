CC      = arm-none-eabi-gcc
OBJCOPY = arm-none-eabi-objcopy
SIZE    = arm-none-eabi-size
OPENOCD = openocd

TARGET  = build/firmware

ifeq ($(OS),Windows_NT)
	SHELL       = cmd.exe
	MKDIR_BUILD = if not exist build mkdir build
	RM_BUILD    = if exist build rmdir /s /q build
else
	MKDIR_BUILD = mkdir -p build
	RM_BUILD    = rm -rf build
endif

CFLAGS  = -mcpu=cortex-m3 -mthumb -std=c11 -O0 -g3 \
          -Wall -Wextra -Wpedantic -ffreestanding \
          -ffunction-sections -fdata-sections \
          -DSTM32F103xB -isystem cmsis/core -isystem cmsis/device

LDFLAGS = -nostartfiles -T linker.ld \
          -Wl,--gc-sections -Wl,-Map=$(TARGET).map

# For Blue Pill clones with non-ST TAPID, run:
#   make flash OPENOCD_EXTRA="-c \"set CPUTAPID 0\""
OPENOCD_FLAGS = -f interface/stlink.cfg $(OPENOCD_EXTRA) -f target/stm32f1x.cfg

SRCS = $(sort $(wildcard *.c))
OBJS = $(SRCS:%.c=build/%.o)

all: $(TARGET).bin

build/%.o: %.c
	@$(MKDIR_BUILD)
	$(CC) $(CFLAGS) -c $< -o $@

$(TARGET).elf: $(OBJS) linker.ld
	$(CC) $(CFLAGS) $(LDFLAGS) $(OBJS) -o $@
	$(SIZE) $@

$(TARGET).bin: $(TARGET).elf
	$(OBJCOPY) -O binary $< $@

flash: $(TARGET).bin
	$(OPENOCD) $(OPENOCD_FLAGS) -c "program $(TARGET).elf verify reset exit"

clean:
	$(RM_BUILD)

.PHONY: all flash clean
