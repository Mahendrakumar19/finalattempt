-- High-impact performance indexes for Final Attempt (MySQL 8 / MariaDB)
-- Safe to run more than once: each index is created only if the table exists and the index does not.
-- Recommended: run on the server after backup:
--   mysql -u <user> -p <db> < backend/migrations/2027_10_performance_indexes.sql

DROP PROCEDURE IF EXISTS fa_add_index_if_missing;
DELIMITER $$
CREATE PROCEDURE fa_add_index_if_missing(
  IN p_table VARCHAR(128),
  IN p_index VARCHAR(128),
  IN p_cols  VARCHAR(512)
)
BEGIN
  IF EXISTS (
    SELECT 1 FROM INFORMATION_SCHEMA.TABLES
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = p_table
  ) AND NOT EXISTS (
    SELECT 1 FROM INFORMATION_SCHEMA.STATISTICS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = p_table AND INDEX_NAME = p_index
  ) THEN
    SET @sql_stmt = CONCAT('CREATE INDEX `', p_index, '` ON `', p_table, '` (', p_cols, ')');
    PREPARE stmt FROM @sql_stmt;
    EXECUTE stmt;
    DEALLOCATE PREPARE stmt;
  END IF;
END$$
DELIMITER ;

-- Blogs
CALL fa_add_index_if_missing('blogs', 'idx_blogs_perf', 'status, publish_target, publishDate');
CALL fa_add_index_if_missing('blogs', 'idx_blogs_category_perf', 'category, status, publishDate');
CALL fa_add_index_if_missing('blogs', 'idx_blogs_slug', 'slug');

-- Current Affairs
CALL fa_add_index_if_missing('current_affair_editions', 'idx_cae_publish_date', 'publishDate');
CALL fa_add_index_if_missing('current_affair_articles', 'idx_ca_perf', 'publishStatus, publishedDate');
CALL fa_add_index_if_missing('current_affair_articles', 'idx_ca_edition', 'editionId, publishStatus');
CALL fa_add_index_if_missing('current_affair_articles', 'idx_ca_edition_created', 'editionId, publishStatus, createdAt');
CALL fa_add_index_if_missing('current_affair_articles', 'idx_ca_cat_status_date', 'category, publishStatus, publishedDate');
CALL fa_add_index_if_missing('current_affair_articles', 'idx_ca_slug', 'slug');
CALL fa_add_index_if_missing('current_affair_media', 'idx_cam_article', 'articleId');
CALL fa_add_index_if_missing('current_affair_compilations', 'idx_cac_type_period', 'type, periodKey');

-- Daily Quizzes
CALL fa_add_index_if_missing('daily_quizzes', 'idx_dq_perf', 'publishDate, isPublished');
CALL fa_add_index_if_missing('daily_quizzes', 'idx_dq_slug', 'slug');
CALL fa_add_index_if_missing('daily_quiz_questions', 'idx_dqq_quiz', 'quizId, createdAt');

-- LMS Courses, Sections, Lessons, Quizzes & Attempts
CALL fa_add_index_if_missing('lms_courses', 'idx_lms_courses_slug', 'slug');
CALL fa_add_index_if_missing('lms_courses', 'idx_lms_courses_pub', 'isPublished, createdAt');
CALL fa_add_index_if_missing('lms_sections', 'idx_lms_sections_course_order', 'courseId, isPublished, orderIndex');
CALL fa_add_index_if_missing('lms_lessons', 'idx_lms_lessons_section_order', 'sectionId, isPublished, orderIndex');
CALL fa_add_index_if_missing('lms_lessons', 'idx_lms_lessons_live_key', 'liveStreamKey, isPublished');
CALL fa_add_index_if_missing('lms_quizzes', 'idx_lms_quizzes_perf', 'courseId, isPublished, createdAt');
CALL fa_add_index_if_missing('lms_questions', 'idx_lms_questions_quiz_order', 'quizId, orderIndex');
CALL fa_add_index_if_missing('lms_quiz_attempts', 'idx_lms_attempts_user_quiz', 'userId, quizId, submittedAt');
CALL fa_add_index_if_missing('lms_quiz_attempts', 'idx_lms_attempts_quiz_status', 'quizId, status, submittedAt');
CALL fa_add_index_if_missing('lms_enrollments', 'idx_lms_enrollments_user_course', 'userId, courseId, enrolledAt');
CALL fa_add_index_if_missing('lms_enrollments', 'idx_lms_enrollments_course_user', 'courseId, userId');
CALL fa_add_index_if_missing('lms_assignment_submissions', 'idx_lms_sub_assign_user', 'assignmentId, userId');
CALL fa_add_index_if_missing('lms_assignment_submissions', 'idx_lms_sub_user_time', 'userId, submittedAt');
CALL fa_add_index_if_missing('course_progress', 'idx_course_progress_student_course', 'studentId, courseId');

-- Chat & Doubts
CALL fa_add_index_if_missing('lms_chat_messages', 'idx_chat_msg_room_created', 'roomId, createdAt');
CALL fa_add_index_if_missing('lms_doubts', 'idx_doubts_course_created', 'courseId, createdAt');
CALL fa_add_index_if_missing('lms_doubts', 'idx_doubts_lesson_created', 'lessonId, createdAt');
CALL fa_add_index_if_missing('lms_doubt_replies', 'idx_doubt_replies_doubt_created', 'doubtId, createdAt');

-- Auth & Sessions
CALL fa_add_index_if_missing('user_sessions', 'idx_user_sessions_user_exp', 'userId, expiresAt');
CALL fa_add_index_if_missing('otp_verifications', 'idx_otp_identifier_exp', 'identifier, expiresAt');

-- CMS Pages, Resources, Notifications & YouTube
CALL fa_add_index_if_missing('custom_pages', 'idx_custom_pages_loc_pub', 'showLocation, isPublished, displayOrder');
CALL fa_add_index_if_missing('custom_pages', 'idx_custom_pages_slug_pub', 'slug, isPublished');
CALL fa_add_index_if_missing('resources', 'idx_resources_cat_sub', 'category, subcategory');
CALL fa_add_index_if_missing('resources', 'idx_resources_downloads', 'downloadCount');
CALL fa_add_index_if_missing('app_notifications', 'idx_app_notif_created', 'createdAt');
CALL fa_add_index_if_missing('youtube_videos', 'idx_yt_videos_published', 'publishedAt');

-- Test Series, Orders, Entitlements, Leads & Book Orders
CALL fa_add_index_if_missing('TestSeries', 'idx_testseries_exam_pub', 'examId, isPublished');
CALL fa_add_index_if_missing('TestSeries', 'idx_testseries_slug', 'slug');
CALL fa_add_index_if_missing('orders', 'idx_orders_user_status', 'user_id, status');
CALL fa_add_index_if_missing('orders', 'idx_orders_series_status', 'series_id, status');
CALL fa_add_index_if_missing('user_entitlements', 'idx_entitlements_user_series', 'user_id, series_id, status');
CALL fa_add_index_if_missing('leads', 'idx_leads_created', 'createdAt');
CALL fa_add_index_if_missing('book_orders', 'idx_book_orders_order', 'orderId');

DROP PROCEDURE IF EXISTS fa_add_index_if_missing;
