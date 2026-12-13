
package com.aegis.aegis_backend.respository;

import java.util.List;
import java.util.Optional;

import org.springframework.data.jpa.repository.JpaRepository;

import com.aegis.aegis_backend.model.Application;

public interface ApplicationRepository extends JpaRepository<Application, Long> {

    List<Application> findByWorkspaceId(Long workspaceId);

    Optional<Application> findByApiKeyHash(String apiKeyHash);

    boolean existsByNameIgnoreCaseAndWorkspaceId(String name, Long workspaceId);

    Optional<Application> findByIdAndWorkspace_IdAndActiveTrue(
            Long id,
            Long workspaceId
    );
}
