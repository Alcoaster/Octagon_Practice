module.exports = (sequelize, DataTypes) => {
    const Task = sequelize.define('Task', {
      title: { type: DataTypes.STRING, allowNull: false },
      description: DataTypes.TEXT,
      deadline: DataTypes.DATE,
      isCompleted: { type: DataTypes.BOOLEAN, defaultValue: false },
      isGroupTask: { type: DataTypes.BOOLEAN, defaultValue: false },
      completedAt: {type: DataTypes.DATE,allowNull: true},
      // Для персональных задач или задач, ожидающих одобрения куратором
      status: { 
        type: DataTypes.ENUM('personal', 'pending', 'approved'),
        defaultValue: 'personal'
      }
    }, {});
  
    Task.associate = function(models) {
        Task.belongsTo(models.User, { 
          foreignKey: 'userId',
          as: 'user'
        });
        Task.belongsTo(models.Group, { 
          foreignKey: 'groupId',
          as: 'group'
        });
        Task.belongsTo(models.Subject, { 
          foreignKey: 'subjectId',
          as: 'subject'
        });
      };
    return Task;
  };