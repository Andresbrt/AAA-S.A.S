package com.aaasas.inmobiliaria.media.infrastructure;

import com.aaasas.inmobiliaria.media.domain.UploadIntent;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.*;
import org.springframework.data.repository.query.Param;
import java.util.*;

public interface UploadIntentRepository extends JpaRepository<UploadIntent, UUID> {
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select u from UploadIntent u where u.id = :id")
    Optional<UploadIntent> findForCompletion(@Param("id") UUID id);
}
