const { Task, User } = require('../models');
const cron = require('node-cron');

class NotificationService {
    static async checkDeadlines(bot) {
        try {
            const now = new Date();
            const weekLater = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
            const threeDaysLater = new Date(now.getTime() + 3 * 24 * 60 * 60 * 1000);

            // Задачи с дедлайном через неделю
            const weekDeadlineTasks = await Task.findAll({
                where: {
                    deadline: { [Op.between]: [now, weekLater] },
                    isCompleted: false
                },
                include: [{ model: User, as: 'user' }]
            });

            // Задачи с дедлайном <= 3 дня
            const urgentTasks = await Task.findAll({
                where: {
                    deadline: { [Op.lte]: threeDaysLater },
                    isCompleted: false
                },
                include: [{ model: User, as: 'user' }]
            });

            // Отправка уведомлений
            for (const task of weekDeadlineTasks) {
                await bot.sendMessage(task.user.telegramId, 
                    `⏰ Напоминание: до дедлайна задачи "${task.title}" осталась неделя!`
                );
            }

            for (const task of urgentTasks) {
                await bot.sendMessage(task.user.telegramId, 
                    `🚨 СРОЧНО: до дедлайна задачи "${task.title}" осталось меньше 3 дней!`
                );
            }
        } catch (error) {
            console.error('❌ Ошибка в checkDeadlines:', error);
        }
    }
}

// Запуск ежедневной проверки в 9:00
cron.schedule('0 9 * * *', () => {
    NotificationService.checkDeadlines(bot);
});

module.exports = NotificationService;