package com.aegis.aegis_backend.respository;

import com.aegis.aegis_backend.model.Incident;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

public interface IncidentRepository extends JpaRepository<Incident, Long> {

    // Existing legacy queries
    List<Incident> findByApplicationIgnoreCaseOrderByCreatedAtDesc(
            String application);

    List<Incident> findByStatusIgnoreCaseOrderByCreatedAtDesc(
            String status);

    List<Incident> findBySeverityIgnoreCaseOrderByCreatedAtDesc(
            String severity);

    List<Incident> findAllByOrderByCreatedAtDesc();

    Optional<Incident> findFirstByApplicationIgnoreCaseAndDescriptionIgnoreCaseAndStatusInOrderByCreatedAtDesc(
            String application, String description, List<String> statuses);

    // Workspace-scoped queries
    Page<Incident> findByApplicationEntity_Workspace_Id(
            Long workspaceId, Pageable pageable);

    List<Incident> findByApplicationEntity_Workspace_IdOrderByCreatedAtDesc(
            Long workspaceId);

    Optional<Incident> findByIdAndApplicationEntity_Workspace_Id(
            Long id, Long workspaceId);

    List<Incident> findByApplicationEntity_Workspace_IdAndStatusIgnoreCaseOrderByCreatedAtDesc(
            Long workspaceId, String status);

    List<Incident> findByApplicationEntity_Workspace_IdAndSeverityIgnoreCaseOrderByCreatedAtDesc(
            Long workspaceId, String severity);

    List<Incident> findByApplicationEntity_IdOrderByCreatedAtDesc(
            Long applicationId);

    long countByApplicationEntity_Workspace_Id(Long workspaceId);

    Optional<Incident>
    findFirstByApplicationEntity_IdAndDescriptionIgnoreCaseAndStatusInOrderByCreatedAtDesc(
            Long applicationId,
            String description,
            List<String> statuses);
}
