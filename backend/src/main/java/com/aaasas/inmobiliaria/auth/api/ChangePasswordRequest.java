package com.aaasas.inmobiliaria.auth.api;

import com.aaasas.inmobiliaria.shared.validation.MaxUtf8Bytes;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

public record ChangePasswordRequest(
    @NotBlank(message = "La contraseña actual es obligatoria")
    String currentPassword,

    @NotBlank(message = "La nueva contraseña es obligatoria")
    @Size(min = 10, max = 72, message = "La contraseña debe tener entre 10 y 72 caracteres")
    @MaxUtf8Bytes(value = 72, message = "La contraseña no puede superar los 72 bytes en UTF-8.")
    @Pattern(
        regexp = "^(?=.*[a-z])(?=.*[A-Z])(?=.*\\d)(?=.*[^A-Za-z0-9\\p{IsWhite_Space}])\\P{IsWhite_Space}+$",
        message = "La contraseña debe incluir mayúscula, minúscula, número, carácter especial y no contener espacios"
    )
    String newPassword
) {}
