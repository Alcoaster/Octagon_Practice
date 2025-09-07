const { User, Group, UserGroup } = require('../models');
require('dotenv').config();

const createAdmin = async () => {
    try {
        // Создаем или находим группу Администраторы
        const [adminGroup] = await Group.findOrCreate({
            where: { name: 'Администраторы' },
            defaults: { 
                name: 'Администраторы',
                isApproved: true
            }
        });

        // Жестко заданный ID администратора
        const ADMIN_TELEGRAM_ID = 1090493508;
        
        // Находим или создаем пользователя
        const [user] = await User.findOrCreate({
            where: { telegramId: ADMIN_TELEGRAM_ID },
            defaults: {
                firstName: 'Денис',
                lastName: 'Администратор',
                username: 'denis_admin'
            }
        });

        // Назначаем роль администратора
        await UserGroup.findOrCreate({
            where: { userId: user.id, groupId: adminGroup.id },
            defaults: { role: 'admin' }
        });

        console.log('✅ Администратор создан успешно!');
    } catch (error) {
        console.error('❌ Ошибка создания администратора:', error);
    }
};

// Запускаем если файл вызван напрямую
if (require.main === module) {
    createAdmin();
}

module.exports = createAdmin;