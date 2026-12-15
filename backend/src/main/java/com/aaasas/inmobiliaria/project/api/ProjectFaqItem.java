package com.aaasas.inmobiliaria.project.api;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record ProjectFaqItem(
    @NotBlank(message = "La pregunta es obligatoria")
    @Size(max = 300, message = "La pregunta no puede superar 300 caracteres")
    String question,

    @NotBlank(message = "La respuesta es obligatoria")
    @Size(max = 2000, message = "La respuesta no puede superar 2000 caracteres")
    String answer
) {}
