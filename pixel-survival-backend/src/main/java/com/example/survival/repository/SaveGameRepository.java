package com.example.survival.repository;

import com.example.survival.entity.SaveGame;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Optional;

public interface SaveGameRepository extends JpaRepository<SaveGame, Long> {

    Optional<SaveGame> findByUserId(Long userId);

    void deleteByUserId(Long userId);
}
