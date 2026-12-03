package com.aaasas.inmobiliaria;

import org.flywaydb.core.api.callback.Callback;
import org.flywaydb.core.api.callback.Context;
import org.flywaydb.core.api.callback.Event;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Component;

import java.sql.PreparedStatement;
import java.sql.SQLException;

/**
 * Callback exclusivo de pruebas (@Profile("test")) que simula el estado previo
 * existente en producción antes de aplicar V22__seed_corales_del_viento_lots_and_media.sql.
 *
 * V22 presupone que el proyecto Corales del Viento (id = 8b6c778a-7393-415d-9bb2-ba01dcdf6a41)
 * ya existía en la tabla projects antes de insertar sus 66 lotes en properties.
 * Este callback NO modifica migraciones históricas ni repara la instalación desde una BD vacía.
 */
@Component
@Profile("test")
public class TestFlywayV22PrerequisiteCallback implements Callback {

    @Override
    public boolean supports(Event event, Context context) {
        return event == Event.BEFORE_EACH_MIGRATE
            && context.getMigrationInfo() != null
            && context.getMigrationInfo().getVersion() != null
            && "22".equals(context.getMigrationInfo().getVersion().getVersion());
    }

    @Override
    public boolean canHandleInTransaction(Event event, Context context) {
        return true;
    }

    @Override
    public void handle(Event event, Context context) {
        String sql = """
            INSERT INTO projects (id, name, slug, status, is_featured, is_published)
            VALUES ('8b6c778a-7393-415d-9bb2-ba01dcdf6a41', 'Condominio Campestre Corales del Viento', 'corales-del-viento', 'EN_PLANOS', true, true)
            ON CONFLICT (id) DO NOTHING
            """;
        try (PreparedStatement ps = context.getConnection().prepareStatement(sql)) {
            ps.executeUpdate();
        } catch (SQLException e) {
            throw new IllegalStateException("Failed to seed prerequisite project row before V22 in test profile", e);
        }
    }

    @Override
    public String getCallbackName() {
        return "TestFlywayV22PrerequisiteCallback";
    }
}
